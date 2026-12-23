# Privacy policy

You can edit local documents in Nomo without an account. Nomo processes them on your device and does not upload their contents to Nomo’s maintainers.

## Scope

This policy covers the native Nomo desktop app for Windows, macOS and Linux starting with version 0.7.0, and the Nomo website. Nomo has no built-in advertising, behavioral tracking or automatic crash reporting. Opening a document with remote images, checking for updates or using cloud features can initiate network requests.

## Data on your device

When you open, edit, search, print or export a document, Nomo reads the files, folders and resources involved. Copy and paste use the system clipboard. Printing sends the selected content to the system print service.

To resume your work, Nomo stores settings, recent paths, favorites, workspace layouts, reading positions and thumbnails on your device. Drafts, edit history, snapshots and offline copies may contain full documents and attachments. Nomo may write a draft to disk before you first save the document.

Diagnostic logs can contain file paths and error messages. Review logs and screenshots before sharing them.

## Updates and downloads

Versions distributed through the website and GitHub check GitHub for releases and release notes at startup by default. If a request fails or times out, Nomo may retry through `gh-proxy.com`. It requests an update package only when you choose to download one. The same proxy may help if the download stalls or fails.

These services receive technical details such as your IP address, request time, requested URL and a client identifier containing the Nomo version. Update requests do not include your documents, recent file list or cloud credentials. You can turn off **Check for updates at startup** under **Settings → About** and still check manually.

The Microsoft Store manages updates for its own edition, which skips the GitHub update process. See the privacy statements for [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement), [GH-Proxy](https://gh-proxy.com/privacy) and [Microsoft](https://www.microsoft.com/privacy/privacystatement).

## Remote images and emoji

**Remote images.** Opening, previewing or exporting a document with remote images can fetch them automatically, even if you never click an image. The image host may see your IP address, the time and the image URL, including any query parameters. When you click an external link, your system opens it in a browser or the associated app.

**Emoji suggestions.** If you trigger emoji suggestions without a usable local cache, Nomo tries to download a fixed version of the emoji catalog from [jsDelivr](https://www.jsdelivr.com/terms/privacy-policy), [jsd.onmicrosoft.cn](https://cdn.onmicrosoft.cn/) or [UNPKG](https://unpkg.com/about) and caches it locally. These services receive standard network request information. Nomo searches the catalog locally and sends neither your search terms nor your document with these requests.

## Cloud sync and image uploads

**WebDAV.** When you set up a workspace under **Settings → Cloud**, Nomo connects to the server you specify using the credentials you provide. It stores the server address, username and folder settings locally. Saved passwords use the operating system’s credential store. The initial sync downloads the entire selected folder, including images and attachments. Background sync then transfers file names, paths, contents, edits and deletions in both directions.

Removing the connection and saving your settings removes the corresponding saved credentials. The offline files and server files remain. Before deleting either copy, make sure sync has stopped so that deletions do not propagate to the other copy.

**PicGo.** With image uploads enabled, inserting an image sends its local file path to your configured PicGo Server or passes it to PicGo-Core as a command argument. Paths can include your device username and folder names. The tool and its plugins read the image and send its contents, file name and required authentication details to the image host according to your configuration. Switch back to local copying to stop future uploads. Manage existing uploads with the image host.

Consult the privacy policies of your chosen WebDAV provider, image servers, upload tools and image hosts for their retention and deletion practices.

## Managing and deleting data

- Removing a folder from Home or clearing recent entries leaves the original files on disk.
- **Settings → Advanced → Application data → Clear usage data** removes usage history, caches, unsaved drafts and snapshots. It keeps settings and themes. **Save drafts and back up unsynced offline files first.**
- The direct Windows installer keeps app data by default when you uninstall. Selecting **Also clear application data** deletes settings and themes as well. Other installation methods follow the operating system or package manager’s removal process.
- Clearing local app data leaves files, logs and backups held by third parties in place. Manage these with the relevant provider.

## Visiting the website

The editor demo runs in your browser and does not send your input to Nomo’s maintainers. The site remembers your language and theme choices in browser local storage. Clear site data to reset them. Depending on the domain you visit, [GitHub Pages](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) or [Cloudflare Pages](https://www.cloudflare.com/privacypolicy/) serves the website and downloads. These services may process your IP address, access time, requested path and browser details. Website download links use the access region provided by Cloudflare to choose a download provider. Some downloads redirect to GitHub Releases or AtomGit, which receive the download request. The website counts download requests by date, website, distribution provider, version and package. The statistics database does not store IP addresses, device identifiers or cookies.

## Feedback and contact

Contact [@LIXianSenQwQ](https://github.com/LIXianSenQwQ) with privacy questions or to request correction or deletion of information you shared directly. Nomo’s maintainers cannot access or delete files on your device or your chosen cloud service.

[GitHub Issues](https://github.com/nomo-md/nomo/issues) are public. Keep private documents, passwords, access tokens and unreviewed logs out of public reports. The date on this page shows when the policy last changed.
