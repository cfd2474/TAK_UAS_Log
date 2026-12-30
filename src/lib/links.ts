/** Source of this modified version: the default branch of the fork. */
export const SOURCE_CODE_URL = 'https://github.com/cfd2474/TAK_UAS_Log';
/** A file of the running version. */
export const sourceUrl = (path: string) => `${SOURCE_CODE_URL}/blob/v${__APP_VERSION__}/${path}`;
/** The newest one, which can be ahead of the running version. */
export const MANUAL_URL = `${SOURCE_CODE_URL}/blob/main/docs/manual.md`;
export const RELEASE_NOTES_URL = `${SOURCE_CODE_URL}/blob/main/docs/release-notes.md`;
export const ISSUES_URL = `${SOURCE_CODE_URL}/issues`;
export const DJI_KEY_GUIDE_URL = `${SOURCE_CODE_URL}#how-to-obtain-your-own-dji-developer-api-key`;
