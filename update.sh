#!/usr/bin/env bash
# Updates TAK UAS Log to the newest released version. Run "./update.sh --help" for the options.
set -u -o pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows must not rewrite paths inside the container

readonly SERVICE=open-dronelog
readonly REGISTRY_IMAGE=ghcr.io/cfd2474/open-dronelog
readonly ROLLBACK_IMAGE=open-dronelog-rollback:previous
readonly BACKUP_DIR=backups
readonly MIN_FREE_GB_DOWNLOAD=3
readonly MIN_FREE_GB_BUILD=8
readonly START_TIMEOUT=120
readonly EXIT_UPDATE_AVAILABLE=10

usage() {
  cat <<'HELP'
Updates TAK UAS Log to the newest released version.

Usage: ./update.sh [options]

  --check            Only report whether an update exists; changes nothing.
                     Prints installed=, target= and update=yes|no, and
                     pending= for a newer version that is not ready yet.
                     Exit code: 0 up to date, 10 update available, 1 error.
  --version X.Y.Z    Install this version instead of the newest one.
                     Going back to an older version is not possible.
  --build            Build the new version on this computer instead of
                     downloading it. This happens automatically when you have
                     changed files that are part of the app.
  --yes              Do not ask for confirmation (for automatic updates).
  --help             Show this text.

The site stays available while the new version is downloaded or built. It then stops briefly
for a backup of the data in backups/ and starts with the new version. If that
version does not start, the previous one is put back.

Exit code: 0 updated or already up to date, 1 failed (the previous version is
kept or put back, unless the message says otherwise).
HELP
}

say() { printf '%s\n' "$*"; }
warn() { printf '%s\n' "$*" >&2; }
fail() { warn "Error: $*"; exit 1; }

# --- Versions ----------------------------------------------------------------

is_version() { [[ $1 =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; }

is_older() { # is_older A B: true when A < B
  local a b i
  IFS=. read -r -a a <<<"$1"
  IFS=. read -r -a b <<<"$2"
  for i in 0 1 2; do
    ((a[i] < b[i])) && return 0
    ((a[i] > b[i])) && return 1
  done
  return 1
}

newest_release() { # newest_release [OLDER_THAN]
  local tag newest=
  while read -r tag; do
    tag=${tag#v}
    is_version "$tag" || continue
    if [ $# -gt 0 ] && ! is_older "$tag" "$1"; then continue; fi
    if [ -z "$newest" ] || is_older "$newest" "$tag"; then newest=$tag; fi
  done < <(git tag --list 'v*')
  printf '%s' "$newest"
}

# --- Downloaded images -------------------------------------------------------

# GitHub publishes the image some minutes after the release.
is_published() { # is_published VERSION
  local answer
  answer=$(docker manifest inspect "$REGISTRY_IMAGE:$1" 2>&1 >/dev/null) && return 0
  case $answer in
    *"manifest unknown"* | *"no such manifest"* | *denied* | *unauthorized*) return 1 ;;
  esac
  fail "The download server could not be reached: $answer"
}

# The image must have been built from exactly the source code of the release.
download_image() { # download_image VERSION COMMIT
  local image="$REGISTRY_IMAGE:$1" revision
  docker pull "$image" || return 1
  revision=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image" | tr -d '\r')
  if [ "$revision" != "$2" ]; then
    warn "The downloaded image was not built from the source code of version $1."
    return 1
  fi
  [ "$(service_image)" = "$image" ] || docker tag "$image" "$(service_image)"
}

# Own changes to files that end up in the image would be lost by downloading it.
has_changed_app_files() {
  ! git diff --quiet HEAD -- . ':(exclude)docker-compose.yml' ':(exclude)*.md'
}

# --- The running site --------------------------------------------------------

container_id() { docker compose ps --quiet "$SERVICE" 2>/dev/null | head -n 1; }

# Asks through the web server, so that an answer means the whole site works.
running_version() {
  local answer
  answer=$(docker compose exec -T "$SERVICE" node -e '
    const get = (path) => fetch("http://127.0.0.1" + path, { signal: AbortSignal.timeout(5000) });
    (async () => {
      if ((await get("/api/flights")).status >= 500) process.exit(1);
      console.log((await (await get("/api/version")).json()).version);
    })().catch(() => process.exit(1));' 2>/dev/null | tr -d '\r') || return 1
  is_version "$answer" && printf '%s' "$answer"
}

wait_for_version() {
  local deadline=$((SECONDS + START_TIMEOUT))
  while ((SECONDS < deadline)); do
    [ "$(running_version)" = "$1" ] && return 0
    sleep 2
  done
  return 1
}

# Copies of the site from before 4.11.0 cannot say which version they are; 0.0.0 stands for them.
installed_version() {
  if [ -n "$(container_id)" ]; then
    running_version || printf '0.0.0'
  else
    local version
    version=$(tr -d '[:space:]' <VERSION 2>/dev/null)
    if is_version "$version"; then printf '%s' "$version"; else printf '0.0.0'; fi
  fi
}

# --- Source code -------------------------------------------------------------

old_commit=
stash_commit=

# Puts the source code back, including the owner's own changes, e.g. to docker-compose.yml.
restore_source() {
  [ -n "$old_commit" ] || return 0
  git reset --quiet --hard "$old_commit" || return 1
  if [ -n "$stash_commit" ]; then
    git stash apply --quiet "$stash_commit" || return 1
    drop_stash
  fi
  old_commit=
}

drop_stash() {
  [ -n "$stash_commit" ] || return 0
  [ "$(git rev-parse --quiet --verify refs/stash)" = "$stash_commit" ] && git stash drop --quiet
  stash_commit=
}

switch_source() { # switch_source TAG
  local before after
  old_commit=$(git rev-parse HEAD) || fail "Cannot read the current commit."
  if ! git diff --quiet HEAD --; then
    before=$(git rev-parse --quiet --verify refs/stash)
    git stash push --quiet --message "update.sh: your changes" || { old_commit=; fail "Your changed files could not be set aside."; }
    after=$(git rev-parse --quiet --verify refs/stash)
    [ "$before" = "$after" ] || stash_commit=$after
  fi
  if ! git merge --quiet --ff-only "$1"; then
    restore_source
    fail "The source code cannot be moved to $1. This happens when this copy has commits of its own, or a file of the new version is in the way."
  fi
  if [ -n "$stash_commit" ] && ! git stash apply --quiet "$stash_commit" >/dev/null 2>&1; then
    warn "Your changes to these files do not fit the new version:"
    git diff --name-only --diff-filter=U >&2
    restore_source || fail "Your changes could not be put back. They are kept in \"git stash\"."
    fail "Nothing was updated. Undo or move those changes, then run this script again."
  fi
}

# --- Update steps ------------------------------------------------------------

backup_file=

back_up_data() {
  backup_file="$BACKUP_DIR/data-v$1-$(date +%Y%m%d-%H%M%S).tgz"
  (
    umask 077
    mkdir -p "$BACKUP_DIR" &&
      docker compose run --rm --no-deps -T --entrypoint sh "$SERVICE" \
        -c 'tar -C "${DATA_DIR:-/data/drone-logbook}" -czf - .' >"$backup_file"
  ) && tar -tzf "$backup_file" >/dev/null 2>&1
}

service_image() { docker compose config --images "$SERVICE" 2>/dev/null | head -n 1; }

# Called when the new version was built but does not run.
roll_back() { # roll_back VERSION HAD_CONTAINER
  warn "Putting the previous version back..."
  docker compose logs --tail 20 "$SERVICE" >&2 2>/dev/null
  docker compose stop "$SERVICE" >/dev/null 2>&1
  restore_source || warn "The source code could not be put back completely."
  if [ "$2" = yes ]; then
    docker tag "$ROLLBACK_IMAGE" "$(service_image)" && docker compose up --detach --no-build "$SERVICE" || return 1
    if [ "$1" = 0.0.0 ]; then return 0; fi
    wait_for_version "$1"
  fi
}

show_release_notes() { # show_release_notes TAG INSTALLED
  local line version show=
  while IFS= read -r line; do
    if [[ $line =~ ^##\ v([0-9.]+) ]]; then
      version=${BASH_REMATCH[1]}
      show=
      if is_version "$version" && is_older "$2" "$version"; then show=yes; fi
    fi
    [ -z "$show" ] || say "  $line"
  done < <(git show "$1:docs/release-notes.md" 2>/dev/null)
}

# --- Main --------------------------------------------------------------------

main() {
  local check= yes= wanted= build=
  while [ $# -gt 0 ]; do
    case $1 in
      --check) check=yes ;;
      --yes | -y) yes=yes ;;
      --build) build=yes ;;
      --version)
        [ $# -ge 2 ] || fail "--version needs a number, e.g. --version 1.2.3"
        wanted=${2#v}
        is_version "$wanted" || fail "\"$2\" is not a version number like 1.2.3"
        shift
        ;;
      --help | -h) usage; exit 0 ;;
      *) usage >&2; exit 1 ;;
    esac
    shift
  done

  # Only the question below may read the input; Docker would otherwise swallow the answer.
  exec 3<&0 </dev/null

  cd "$(dirname "${BASH_SOURCE[0]}")" || fail "Cannot open the folder of this script."
  command -v git >/dev/null || fail "Git is not installed."
  command -v docker >/dev/null || fail "Docker is not installed."
  docker compose version >/dev/null 2>&1 || fail "Docker Compose (\"docker compose\") is not installed."
  docker info >/dev/null 2>&1 || fail "Docker is not running, or you may not use it. Try again with sudo."
  [ "$(git rev-parse --show-cdup 2>/dev/null)" = "" ] && [ -e .git ] || fail "This folder is not a Git copy of the project. See \"Quick start\" in README.md."
  docker compose config --quiet || fail "docker-compose.yml is not valid."

  git fetch --quiet --tags origin || fail "The newest version could not be looked up on GitHub."
  local target installed tag pending=
  target=${wanted:-$(newest_release)}
  [ -n "$target" ] || fail "No released version was found."
  tag="v$target"
  git rev-parse --quiet --verify "$tag^{commit}" >/dev/null || fail "Version $target does not exist."
  installed=$(installed_version)

  if [ -z "$build" ] && has_changed_app_files; then
    build=yes
    [ -n "$check" ] || say "You have changed files that are part of the app, so a new version is built here."
  fi
  # Look for the newest version that can be downloaded already.
  while [ -z "$build" ] && is_older "$installed" "$target" && ! is_published "$target"; do
    [ -z "$wanted" ] || fail "Version $target cannot be downloaded (yet). Try again later, or use --build."
    pending=${pending:-$target}
    target=$(newest_release "$target")
    if [ -z "$target" ] || ! is_older "$installed" "$target"; then target=$installed; fi
  done
  tag="v$target"

  local update=no
  if is_older "$installed" "$target"; then update=yes; fi
  if [ -n "$check" ]; then
    say "installed=$installed"
    say "target=$target"
    say "update=$update"
    [ -z "$pending" ] || say "pending=$pending"
    [ "$update" = no ] || exit "$EXIT_UPDATE_AVAILABLE"
    exit 0
  fi
  if [ "$update" = no ]; then
    if [ -n "$wanted" ] && is_older "$target" "$installed"; then
      fail "Version $installed is installed. Going back to $target is not possible."
    fi
    if [ -n "$pending" ]; then
      say "Version $pending was released, but cannot be downloaded yet. Try again later, or use --build."
    else
      say "TAK UAS Log is up to date (version $installed)."
    fi
    exit 0
  fi

  # Two updates at the same time would undo each other's work.
  lock_dir="$(git rev-parse --git-dir)/update-sh.lock"
  mkdir "$lock_dir" 2>/dev/null || fail "Another update is running. If that is not so, delete the folder $lock_dir."
  trap 'rmdir "$lock_dir" 2>/dev/null' EXIT

  if [ "$installed" = 0.0.0 ]; then say "Installed: an earlier version without a number"; else say "Installed: $installed"; fi
  say "New:       $target"
  say
  show_release_notes "$tag" "$installed"
  if [ -z "$yes" ]; then
    local answer
    read -r -p "Update now? [y/N] " answer <&3 || answer=
    [[ $answer =~ ^[Yy]([Ee][Ss])?$ ]] || { say "Nothing was changed."; exit 0; }
  fi

  local free need=$MIN_FREE_GB_DOWNLOAD
  [ -z "$build" ] || need=$MIN_FREE_GB_BUILD
  free=$(df -Pk . | awk 'NR == 2 { print int($4 / 1024 / 1024) }')
  [ "${free:-0}" -ge "$need" ] || fail "At least $need GB of free disk space is needed, but there are only ${free:-0} GB."

  local container had_container=no old_rollback
  old_rollback=$(docker image inspect --format '{{.Id}}' "$ROLLBACK_IMAGE" 2>/dev/null)
  container=$(container_id)
  if [ -n "$container" ]; then
    docker tag "$(docker inspect --format '{{.Image}}' "$container")" "$ROLLBACK_IMAGE" || fail "The current version could not be kept for going back."
    had_container=yes
  fi

  # Nothing the site uses has changed yet, so stopping here only has to restore the source code.
  trap 'warn "Stopped."; restore_source; exit 1' INT TERM
  switch_source "$tag"
  if [ -n "$build" ]; then
    say "Building version $target. The first time this can take 15 minutes or more..."
    docker compose build "$SERVICE"
  else
    say "Downloading version $target..."
    download_image "$target" "$(git rev-parse "$tag^{commit}")"
  fi || {
    restore_source || warn "The source code could not be put back completely."
    fail "The new version could not be prepared. The site still runs the previous version."
  }

  # From here on the site is down: finish or roll back, but do not stop halfway.
  trap '' INT TERM
  say "Backing up the data..."
  docker compose stop "$SERVICE" || warn "The site could not be stopped cleanly."
  if ! back_up_data "$installed"; then
    rm -f "$backup_file"
    roll_back "$installed" "$had_container" || fail "The backup failed and the previous version did not start. Look at \"docker compose logs\"."
    fail "The backup failed, so nothing was updated. The previous version is running again."
  fi
  say "Backup: $backup_file ($(du -h "$backup_file" | cut -f 1))"

  say "Starting version $target..."
  if ! docker compose up --detach --no-build "$SERVICE" || ! wait_for_version "$target"; then
    if roll_back "$installed" "$had_container"; then
      fail "Version $target did not start. The previous version is running again."
    fi
    fail "Version $target did not start, and neither did the previous one. Your data is in $backup_file. See \"Updating\" in README.md for how to restore it."
  fi

  drop_stash
  # Only the version before this one is kept for going back. Docker refuses to delete images in use.
  if [ -n "$old_rollback" ] && [ "$old_rollback" != "$(docker image inspect --format '{{.Id}}' "$ROLLBACK_IMAGE" 2>/dev/null)" ]; then
    docker image rm "$old_rollback" >/dev/null 2>&1
  fi
  [ "$installed" = 0.0.0 ] || docker image rm "$REGISTRY_IMAGE:$installed" >/dev/null 2>&1
  say "TAK UAS Log $target is running."
}

# On one line with exit, because the update replaces this file while Bash is reading it.
main "$@"; exit
