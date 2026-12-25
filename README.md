# Ledge

A notes app for the Mac. Every page is a plain Markdown file on your own disk.

Ledge is a Claude artifact that you install as a Mac app. It is plain JavaScript and CSS, with no build step.

## What it does

- Pages with headings, tasks, tables and pictures.
- Lists as a table or a board.
- Saves articles to read later.
- Finds screenshots by the words in them.
- Shows voice journal entries made with Open Mic.
- Quick note from any app with Option+Shift+N.

## Install

You need a Mac with the Claude desktop app. Nothing else is needed.

1. Download this repo with **Code > Download ZIP**.
2. In the Claude desktop app, attach the zip and ask:

   > Create an artifact from the files in this zip, exactly as they are, titled Ledge. Declare the capabilities desktop and sample.

3. Open the artifact and click **Install App**.

## Before you install

- Ledge asks for full access, because it keeps your notes as files in a `Ledge` folder in your home folder.
- Claude sees your notes only when you ask it something.

## Look at it in a browser

In this folder, run:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. You see a preview with sample data. The Mac features work only in the installed app.

## Credits

- Fonts: Oswald, Onest and IBM Plex Mono, under the SIL Open Font License. See `ds/fonts/LICENSES.txt`.
- Look: the [Cutaway design system](https://github.com/Yoshitd/cutaway-design-system).
- Matterhorn picture: made from a public-domain photo of about 1900, Library of Congress, LCCN 2001703299.
- Bundled libraries: Tiptap, ProseMirror, linkifyjs, marked, Turndown and Readability. See `THIRD-PARTY-NOTICES.txt`.

## Licence

MIT. See `LICENSE`. The fonts and the bundled libraries keep their own licences. See `ds/fonts/LICENSES.txt` and `THIRD-PARTY-NOTICES.txt`.
