# Weekly name read

Every website and page the live library lists needs a line in `data/names/` (`sites.tsv`, `pages.tsv`). A name with no line is worked out by rule, and the rule is not sure of every one. This runbook is the weekly pass that reads the names with no line yet and adds them, as one pull request.

`SPEC.md` (Names) says what the lines mean and what wins. Names are English: a job is one of the English labels in `src/page-jobs.mjs`, and a site is its short English product name.

## 1. Get the names with no line

The Capture workflow writes this list after each publish, as an artifact named `unlisted-names-<run id>` (`.github/workflows/capture.yml`, `src/unlisted-names.mjs`). It is made from the library that run just published, with no extra Backblaze read and no key here.

1. Find the newest run of the Capture workflow on `main` that has an `unlisted-names-*` artifact (GitHub: the workflow's runs and their artifacts, read through the GitHub connection).
2. Download that artifact to `$TMP/unlisted.txt`.
3. Read its first line: `# library <md5>, generated <time>` names the library the list was made from. Record that md5 and time in the report.
4. The rest of the file has two sections, each opened by a `#` line with its count: `domain<TAB>name today` for websites, and `address<TAB>name today<TAB>page title` for pages. Both are the names with no line in `data/names/`.

No run published this week: a Capture run that skips, or whose publish is refused, writes no artifact. Then the newest artifact still describes the newest library that was published. Read it, and say in the report which run and time it came from, and that no publish happened this week. If there is no artifact at all, stop and report that. Do not fall back to another copy of the library.

## 2. Read each name

For a site, read its home page title, its name as the site shows it (logo, header, title), and its public image when the name is not clear. The image is `https://thai-ui-library.vercel.app/img/<variant>/<file>`, where the key is the `imageKeyPublic` of a version of one of its screens in the library.

For a page, read its address, its title, the menu words that lead to it, and its public image when the job is not clear from the first three.

Decide:

- **Site name.** The English name the site uses for itself: `KTC`, `Ramkhamhaeng University` for `ru.ac.th`. Use the product name, not the company's full legal name. When the site has no English name, use its Thai name as the site writes it. A public body's domain is an abbreviation, so do not take the name from the domain alone.
- **Page job.** The English job that says what the page is for, from the labels in `src/page-jobs.mjs`. The job is what a visitor would look for, not the page's title.
- **Page words.** Add words only where the job alone does not say which page this is. Keep the site's own words as they are, Thai included, after the job. Put the job and the words in the same column order as the file.
- **Unsure.** Leave the job empty and give the site's own words (the file keeps `job` empty and `words` set). Do not guess. A line that is not sure is still a line, and the next read can change it.

## 3. Add the lines

Append to `data/names/sites.tsv` (`domain<TAB>name`) and `data/names/pages.tsv` (`address<TAB>job<TAB>words`). Keep the header comments. Never list a line twice; the parser refuses it.

Check that every name in the list now has a line:

```bash
grep -v '^#' "$TMP/unlisted.txt" | cut -f1 | while IFS= read -r key; do grep -qF "$key"$'\t' data/names/sites.tsv data/names/pages.tsv || echo "still unnamed: $key"; done
node --test tests/names.test.mjs
```

No output from the loop means every name has a line. The next Capture run's artifact must then list `# 0 websites` and `# 0 pages`, and that is the check after merge. If it does not, the read is not done: start again from step 1.

Change only `data/names/` and this document. A name the rules get wrong is reported, not fixed in `src/`.

## 4. Sample check

Before the pull request, draw 50 names from the lines just added in this read. An empty list has none to draw, so say so in the report instead of sampling old names (a fixed random seed, written down in the report). An independent reviewer reads each one against the page and marks it right or wrong. Three or more wrong of 50 (over 5%) is not done: fix the wrong ones and sample again. A batch under 50 lines is checked in full.

## 5. Pull request

One pull request per run, title `chore(names): name the sites and pages added this week`. Body: the count of each section before and after, the sample result, and the library time and run the list came from. Merge only on the merge card.

## 6. Tokens

Record the tokens the run used (input plus output, all agents) in the report. A run that uses more than 500,000 tokens asks the captain before the next weekly run is scheduled.
