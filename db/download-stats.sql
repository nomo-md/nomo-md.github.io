CREATE TABLE IF NOT EXISTS download_counts (
    day TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('cloudflare', 'github-pages')),
    target TEXT NOT NULL CHECK (target IN ('atomgit', 'cloudflare', 'github-pages', 'github-releases')),
    tag TEXT NOT NULL,
    platform TEXT NOT NULL CHECK (platform IN ('windows', 'macos', 'linux')),
    package_kind TEXT NOT NULL,
    asset_name TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
    PRIMARY KEY (day, source, target, tag, platform, package_kind, asset_name)
);
