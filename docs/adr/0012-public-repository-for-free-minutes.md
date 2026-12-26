# The repository is public, so the capture's minutes are free

Status: accepted 2026-12-26. Replaces the minute cost in ADR 0011, and the reason it gave for not taking a public repository. The rest of ADR 0011 stands.

ADR 0011 kept the repository private, so every workflow run drew on the plan's included minutes and the capture stopped itself at 1,600 a month, CI included. GitHub's standard runners, which every job here uses, are free in a public repository and draw nothing from that allowance. The owner chose to make the repository public for that, accepting that the code can be read.

- **The gate counts only billed minutes.** Each run reads the repository's visibility. When it is public, no minutes are counted and none stop a run. When it is private or internal, the 1,600-minute limit stands as before, so making it private again needs no change. A run that cannot read the visibility does not go ahead. The storage and artifact limits are unchanged.
- **Readable by anyone:** the code and its whole history, with each commit's author name and email; issues and pull requests; workflow logs and run summaries; and artifacts, which hold captured pages of public websites and the names with no line. Secrets stay hidden and are not given to runs from forks. CI's pull request runs need none, and the capture runs only on its schedule, a manual start or a push by someone with write access.
- **Checked before the change:** every branch and pull request head, and every issue, pull request and comment, were searched for keys and tokens. None were found.
- **Schedules can stop.** GitHub turns off a public repository's scheduled workflows after 60 days with no activity in it. The alert step runs in the same workflow, so it cannot report that.
