# Domain docs

This is a single-context repo: one `GLOSSARY.md` at the root, and the decisions in `docs/adr/`.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root: the terms the code and the docs use.
- **`docs/adr/`**: the ADRs that touch the area you are about to work in.

## Use the glossary's vocabulary

When your output names a domain concept (an issue title, a refactor proposal, a test name), use the term as `GLOSSARY.md` defines it. Do not drift to a synonym the glossary says to avoid. If a concept you need is not in the glossary, say so: either the term is new and should be added, or the language is wrong.

## Flag ADR conflicts

If your output contradicts an ADR, say so rather than overriding it silently:

> _Contradicts ADR 0008 (full-resolution images for everyone), but worth reopening because…_
