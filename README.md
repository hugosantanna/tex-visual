# TeX Visual

[![CI](https://github.com/hugosantanna/tex-visual/actions/workflows/ci.yml/badge.svg)](https://github.com/hugosantanna/tex-visual/actions/workflows/ci.yml)

A visual editor for LaTeX in VS Code, in the style of Overleaf's Visual Editor. You edit the real
`.tex` source, and everything the cursor is not touching is shown rendered: math, headings,
theorems, tables, figures, references and citations. The view updates as you type.

![A LaTeX paper open in TeX Visual](docs/rendered.png)

Put the cursor in a formula and you get its source back, with a live preview that follows your
typing:

![Editing a display equation: source with live preview](docs/editing.png)

Inline formulas do the same with a preview bubble above the cursor:

![Editing inline math: preview bubble](docs/inline.png)

## Install

TeX Visual is not on the Marketplace yet. Install the packaged extension from the latest release:

```sh
curl -fLO https://github.com/hugosantanna/tex-visual/releases/latest/download/tex-visual.vsix
code --install-extension tex-visual.vsix
```

Then run **Developer: Reload Window**. To update, run the same two commands again. What each
release adds is in the [changelog](CHANGELOG.md).

- **No terminal:** download `tex-visual.vsix` from the
  [latest release](https://github.com/hugosantanna/tex-visual/releases/latest), open the Extensions
  view, click `⋯` and choose **Install from VSIX…**
- **Cursor, VSCodium, Windsurf:** same commands with `cursor` or `codium` in place of `code`.
- **Windows (PowerShell):** `curl.exe -fLO <same URL>`, then the same `code` command.

Requires VS Code 1.90 or newer. It works alongside
[LaTeX Workshop](https://github.com/James-Yu/LaTeX-Workshop), which you still want for
compiling; neither needs the other.

## Use

Open any `.tex` file and press `Cmd+Shift+V` (`Ctrl+Shift+V` on Windows and Linux). The same
shortcut switches back to the plain text editor.

| | |
|---|---|
| `Cmd+Shift+V` | switch the current tab between text and visual editor |
| `Cmd+K V` | open the visual editor beside the source, scroll-synced both ways |
| `</>` button in the title bar | show raw source inside the visual editor |
| click on anything rendered | reveal its source and edit it |
| click the title, the authors or the date | edit `\title{…}`, `\author{…}` or `\date{…}`, in the preamble or wherever it is written |
| click a table cell | edit that cell; `Tab` / `Shift+Tab` next and previous cell, `Enter` / `↑` `↓` the row below or above, `Cmd+Enter` new row below, `Esc` cancel |
| `</>` on a table (shown on hover), or `Cmd+click` it | the table's LaTeX source |
| `Cmd+click` a reference or citation | jump to its label or bibliography entry |
| `Cmd+B`, `Cmd+I` | wrap the selection in `\textbf{}`, `\emph{}` |
| `Enter` after `\begin{env}` | inserts the matching `\end{env}` |
| `Cmd+S` | save, and compile with your LaTeX Workshop recipe |
| `Cmd+Alt+B` | compile now |
| `Cmd+F` | search |

There are two example papers: [`examples/demo.tex`](examples/demo.tex) (theory: theorems, aligned
equations, a `thebibliography`) and [`examples/paper.tex`](examples/paper.tex) (applied: tables kept
in their own files, table notes, subfigures, an appendix, a `.bib` file, paragraphs wrapped in the
source). Between them they exercise everything below.

To make the visual editor the default for `.tex` files, add this to your settings:

```json
"workbench.editorAssociations": { "*.tex": "texVisual.editor" }
```

## What gets rendered

- **Math.** `$…$`, `\(…\)`, `\[…\]`, `$$…$$`, `equation`, `align`, `gather`, `alignat`, `multline`
  and their starred forms, through KaTeX. Your `\newcommand`, `\def`, `\DeclareMathOperator` and
  `\DeclarePairedDelimiter` definitions are picked up from the preamble, including the preamble of
  the root file when you are editing an `\input` file. Files the preamble pulls in are read too:
  an `\input` and the files it names in turn, and a package of your own kept beside the root file
  (`\usepackage{style/macros}` with a `style/macros.sty` there).
- **Numbering.** Sections, equations (per row in `align`), theorem-like environments from
  `\newtheorem` (shared and section-wise counters included), figures, subfigures, tables and
  `enumerate` items are numbered from the source. `\ref`, `\eqref`, `\cref` and `\autoref` show
  those numbers and update the moment you add or move something. The count follows `\appendix` and
  `\begin{appendices}`, `\setcounter`, `\numberwithin`, `\renewcommand{\thetable}{A\arabic{table}}`
  and `\crefname`, and it runs through the files the document `\input`s, so a table or a section
  kept in another file still takes its number. Labels the editor cannot see fall back to the `.aux`
  file of the last build.
- **Citations and references.** `\citet`, `\citep`, `\cite`, `\textcite`, `\parencite` and
  friends show author–year text, read from your `.bib` files or from `\bibitem` entries.
  `\bibliography{…}` and `\printbibliography` show the list of cited entries.
- **Structure.** `\title`/`\author`/`\date` at `\maketitle` (with `\thanks` notes under the
  block), `abstract`, sectioning commands,
  `\paragraph`, theorem and `proof` environments, `itemize`/`enumerate`/`description`, footnotes,
  `\emph`, `\textbf`, `\texttt`, `\textsc`, `\underline`, `\sout`, `\href`, `\url`.
- **Paragraphs.** A paragraph fills the width of the page however its source is wrapped: on one
  long line, at 80 columns, or one sentence per line. A single line break is the space TeX makes
  of it, and a blank line starts a new paragraph. The file keeps its line breaks; the `</>` button
  shows them. `\\`, `\item`, headings, displays, tables and lines that hold only commands still
  start a line of their own.
- **Color.** `\textcolor`, `\color`, `\hl` and `\colorbox` show their color, in text and in math,
  with xcolor's names (`dvipsnames` and `svgnames` included), the colors you `\definecolor`, and
  mixes like `red!60!black`. A macro of your own that colors its argument, such as
  `\newcommand{\edit}[1]{\textcolor{red}{#1}}`, colors it here too, and one that strikes it out
  (`\textcolor{red}{\sout{#1}}`) strikes it out.
- **Floats.** `tabular` (with `booktabs` rules, `\multicolumn` and `\multirow`) as a table,
  `\includegraphics` for PDF, PNG and JPEG files, and numbered captions. A table kept in its own
  file is drawn where its `\input{tables/…}` stands and redrawn when the file changes on disk.
  Tables are edited cell by cell: click a cell and type its LaTeX. For a table written in the
  document that is an ordinary edit of the document; for a table pulled in with `\input` the cell
  is changed in that table's own file, which is saved.
  `threeparttable` notes, `\caption*` and `\parbox` notes read as notes, subfigures sit side by
  side with their (a), (b) captions, and font-size switches such as `\small` in front of a table
  are honoured.
- **Your own macros.** Besides math macros, a macro used in running text shows what it stands
  for: `\newcommand{\nObs}{11,672}` reads as 11,672. A comment macro reads as it prints: with
  `\newcommand{\hugo}[1]{\textcolor{red}{\textbf{[Hugo: #1]}}}`, `\hugo{check this}` is a bold
  red **[Hugo: check this]**.
- **Typography.** `~`, `--`, `---`, TeX quotes, accents such as `\"o` and `\'e`, and escaped
  characters are shown as the characters they produce.

Commands that only steer layout (`\centering`, `\vspace{…}`, `\setlength{…}{…}`, `\clearpage`
and the like) take no room until the cursor reaches them. Anything it does not understand is left
as source, dimmed.

## How it works

The editor is a VS Code *custom text editor*: a webview running
[CodeMirror 6](https://codemirror.net), with decorations that replace source ranges by rendered
widgets (Overleaf's editor is built on CodeMirror 6 too). The VS Code text document stays the
single source of truth:

- Edits in the visual editor are applied to the document as ordinary text edits, so saving,
  undo/redo, hot exit, build-on-save and source control behave exactly as in the text editor.
- Changes made anywhere else (a text editor on the same file, a formatter, `git checkout`, an AI
  assistant) appear in the visual editor immediately. Concurrent edits are rebased rather than
  overwritten.

Saving compiles, if you use LaTeX Workshop to build. LaTeX Workshop itself only builds while a
text editor is the active editor, so for a save made from the visual editor TeX Visual runs its
recipe instead: the tools of the recipe named by `latex-workshop.latex.recipe.default` (else the
first one), with the same placeholders, in the same folder. It follows
`latex-workshop.latex.autoBuild.run` (nothing is built when that is `never`), prints what the tools
say to the *TeX Visual* output channel, and LaTeX Workshop's PDF viewer reloads when the PDF
changes. Turn it off with `texVisual.buildOnSave`.

The default rendering runs entirely in JavaScript. A small scanner in [`src/webview/latex.js`](src/webview/latex.js)
tokenizes the file on each change (a couple of milliseconds for a typical paper) and
[`src/webview/decorate.js`](src/webview/decorate.js) decides what to draw.

## Settings

| Setting | Default | |
|---|---|---|
| `texVisual.fontSize` | `16` | body font size in pixels |
| `texVisual.fontFamily` | `""` | CSS `font-family` for body text (default: Charter, Palatino, Georgia) |
| `texVisual.maxWidth` | `46` | width of the text column, in rem |
| `texVisual.lineNumbers` | `true` | line numbers of the source in the left margin |
| `texVisual.followCursor` | `true` | keep the visual editor and a text editor on the same file scrolled together |
| `texVisual.tikzPreview` | `false` | render visible TikZ pictures locally (experimental) |
| `texVisual.buildOnSave` | `true` | compile with the LaTeX Workshop recipe when a file is saved from the visual editor |

Colors follow your VS Code theme, light or dark.

## Limitations

- It is a fast approximation of your document, not the typeset result. Packages that change layout
  are ignored, and page breaks, floats placement and fonts are not those of the PDF.
- Math is limited to what [KaTeX supports](https://katex.org/docs/supported.html). A formula it
  cannot parse is shown in red with the error as a tooltip. Macros with optional arguments are
  rendered with their default value.
- Enable `texVisual.tikzPreview` to draw `tikzpicture` blocks. Click a diagram to edit its source;
  moving the cursor outside the block redraws it. The first visible picture loads a bundled
  TikZJax worker. It uses supported TikZ libraries, styles, colors and command definitions from
  the project preamble. Unsupported TeX packages, missing inputs, errors and timeouts leave
  the source visible. The worker reads only its bundled resources.
- `verbatim`, listings and algorithm environments stay as source.
- Table editing changes what is in the cells and adds rows. Columns, rules and merged cells are
  changed in the source (`</>` on the table). An edit of an `\input` table is undone in that file,
  not from the document that includes it; a table a script generates is overwritten the next time
  the script runs.
- A build started from the visual editor reports its errors in the *TeX Visual* output channel, not
  in the Problems panel. It runs the default (or first) recipe: the recipe LaTeX Workshop used last
  and `% !TEX program` comments are not followed (`% !LW recipe = …` is).
- LaTeX Workshop's IntelliSense does not reach into the visual editor. It has its own completion:
  labels after `\ref{`, keys after `\cite{`, environments after `\begin{`, and the common
  commands and your own macros after a backslash.
- Numbering is exact for a root file. A file that is itself `\input` into another starts counting
  at 1; what it does not define comes from the `.aux`.
- The reference list is formatted author–year whatever the bibliography style, and shows the
  entries cited in the files it can see.
- Developed and tested on macOS. Nothing in it is platform-specific, but Windows and Linux have
  had less use; please [open an issue](https://github.com/hugosantanna/tex-visual/issues) if
  something misbehaves.

## Development

```sh
git clone https://github.com/hugosantanna/tex-visual
cd tex-visual
npm install
npm run install-local      # build, package, and install into your VS Code
```

| | |
|---|---|
| `npm run build` | bundle the webview into `media/` |
| `npm test` | scanner unit tests (numbers checked against what `pdflatex` writes to the `.aux`), then headless-Chrome renders of both example papers and a 1,500-step random-edit fuzz test on each (needs Chrome, Chromium or Edge; set `CHROME_PATH` if needed) |
| `npm run test:e2e` | macOS: runs the sync tests inside a throwaway VS Code instance |
| `node test/shot.mjs paper.tex out/` | screenshot any `.tex` file as the editor would render it |

Releases are cut by pushing a tag: `npm version patch && git push --follow-tags` builds the
`.vsix` in CI and attaches it to a GitHub release, with that version's section of
[`CHANGELOG.md`](CHANGELOG.md) as the release notes.

## Basil

TeX Visual continues [Basil](https://github.com/hugosantanna/basil), an earlier visual editor for
LaTeX in VS Code that rendered the document as HTML blocks with click-to-edit text areas. What Basil
did for real papers (tables from `\input` files, `threeparttable` notes, subfigures, `\thanks`
footnotes, a formatted reference list, command completion) is here, on an editor where the rendered
text itself is editable. Its language-model commands and its math previews for the plain text
editor were not carried over.

## License

[MIT](LICENSE). Bundled third-party software is listed in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Not affiliated with Overleaf.
