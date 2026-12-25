/// The released version, from the VERSION file in the repository root.
pub const VERSION: &str = include_str!("../../VERSION").trim_ascii();

#[cfg(test)]
mod tests {
    use super::VERSION;

    #[test]
    fn version_is_major_minor_patch() {
        let parts: Vec<&str> = VERSION.split('.').collect();
        assert_eq!(parts.len(), 3, "{VERSION}");
        assert!(parts.iter().all(|part| part.parse::<u32>().is_ok()), "{VERSION}");
    }
}
