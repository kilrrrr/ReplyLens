<div align="center">

<img src="ReplyLens/icons/128.png" alt="ReplyLens" width="88" height="88">

# ReplyLens

**Find the replies you still want to answer on X.**

Hide conversations you’ve answered, filter out abuse and promotions, and sort the remaining threads by likes or views. Everything happens in the reply section of the original post.

[![Version](https://img.shields.io/badge/release-v1.0-2166df?style=flat-square)](https://github.com/kilrrrr/ReplyLens/releases/tag/v1.0)
[![Chrome and Edge](https://img.shields.io/badge/Chrome_%7C_Edge-Manifest_V3-17243a?style=flat-square)](#quick-start)
[![Local processing](https://img.shields.io/badge/data-on_device-087e60?style=flat-square)](PRIVACY.md)

**[Download v1.0](https://github.com/kilrrrr/ReplyLens/releases/download/v1.0/ReplyLens-1.0.zip)** · [Installation](#quick-start) · [Controls](#controls) · [Privacy](PRIVACY.md) · [Report a bug](https://github.com/kilrrrr/ReplyLens/issues/new)

</div>

![ReplyLens in an offline example. The Unanswered filter is on, four replies are hidden, and the three remaining replies have 126, 41 and 37 likes.](assets/replies.png)

## A quick way to catch up

Imagine returning to a post with 200 replies. Turn on **Unanswered** to hide conversations you’ve already joined. Choose **Likes ↓** to bring the most liked remaining replies to the top. Switch to **Views ↓** to see which ones reached the most people. Your filters stay on.

A thread moves as a unit. If a question has 10 likes and your answer has 500, ReplyLens ranks the thread using the question’s 10 likes. A second question with 25 likes goes above it.

## Quick start

1. Download [ReplyLens-1.0.zip](https://github.com/kilrrrr/ReplyLens/releases/download/v1.0/ReplyLens-1.0.zip) and extract it to a folder you’ll keep.
2. Open the extensions page for your browser and switch on **Developer mode**.

   | Desktop browser | Paste into the address bar |
   | --- | --- |
   | Microsoft Edge | `edge://extensions` |
   | Google Chrome | `chrome://extensions` |

3. Select **Load unpacked** and choose the inner **ReplyLens** folder. It contains `manifest.json`.
4. Save any open drafts, reload your X tabs once and open a post. Look for **ReplyLens** just below it.

**Try it offline.** Open `ReplyLens-Demo.html` from the extracted release. The demo uses fictional accounts and sample replies. Reload it to start over.

**Installing from source?** Choose **Code → Download ZIP**, extract the archive and select the [ReplyLens](ReplyLens) subfolder in step 3. The extension runs directly from these files.

## Controls

| In the thread | What it does |
| --- | --- |
| **Blue only** | Hides threads started by accounts without a blue check, including any replies you left underneath. |
| **Hide abuse** | Filters common insults in English and Chinese. |
| **Unanswered** | Hides a whole conversation when your reply is visible in it or your history shows that you answered it. |
| **Hide mine** | Hides your replies while keeping other people’s replies visible. |
| **Views ↓ / Likes ↓** | Sorts by the selected count on each top-level reply. Click the active sort again to restore X’s order. |
| **↻** | Re-sorts the currently loaded replies using the latest counts. |
| **✓** | Marks a reply as answered on this device. It never posts a reply. |
| **Hidden** | Opens a list of hidden replies, why they were hidden and any marks you can remove. |
| **ReplyLens** | Pauses or resumes filtering and automatic reply tracking. |

Open the extension popup to mute words, filter promotions or hide posts you’ve replied to on Home. Separate muted words with commas. Changes take effect immediately.

<details>
<summary><strong>See what the hidden count includes</strong></summary>

Each reply counts once, even if it matches several filters. In the example below, an answered question and its follow-up account for two of the four hidden replies. The other two match the abuse and promotion filters.

<img src="assets/hidden.png" width="610" alt="Hidden replies with the reasons Answered thread, Possible abuse and Possible promotion">

</details>

## How sorting works

- ReplyLens uses the total view or like count that X displays on the first reply in each thread. It ignores hourly estimates, nested replies and quoted posts.
- Filters run before sorting. Only one sorting mode can be active at a time. Ties retain their original order, and missing counts go last.
- X loads and removes replies as you scroll. ReplyLens ranks continuous groups currently on the page and leaves your reading position alone as new groups arrive. Use **↻** to include new arrivals. Replies behind a “Show more” control need to be loaded first.

## Reply history and privacy

ReplyLens uses the `storage` permission and runs on `https://x.com/*` and `https://www.x.com/*`. Its filters run locally with no separate account, analytics service or API key.

When X confirms a reply was sent, ReplyLens can remember the ID of the post you answered under your X handle. Manage this in **Reply history & import**. To include older replies, select `data/tweets.js` from your extracted X archive. The archive reader parses the file locally as data and keeps only the target IDs. Clearing this history leaves your posts on X untouched.

[Read the privacy policy](PRIVACY.md) · [Review the manifest](ReplyLens/manifest.json) · [Inspect the archive reader](ReplyLens/rules.js)

## Build and test

Use Python 3.10+ to generate the release ZIP, store package and standalone demo in `outputs/`. The extension itself has no build step.

```sh
python scripts/build.py
```

Run the rule tests with Node.js 20+ and the browser checks with Playwright. Browser tests use a temporary Chromium profile and simulated X pages.

```sh
node --test tests/test_rules.cjs
python -m pip install playwright
python -m playwright install chromium
python tests/test_extension.py
python tests/test_ranking.py
python tests/check_demo.py
```

### Project structure

| Path | Purpose |
| --- | --- |
| [ReplyLens/](ReplyLens/) | The unpacked extension, including the toolbar, popup and history page |
| [scripts/](scripts/) | Package builder and offline demo generator |
| [tests/](tests/) | Rule, layout, scrolling and history tests |
| [docs/guide.txt](docs/guide.txt) | The usage guide included with the release |
| [assets/](assets/) | Screenshots from the offline demo |

## FAQ

**Why is an answered conversation still visible?**  
X may have hidden your follow-up, or you may have replied on another device. Use **✓** to mark it or import your archive. You can also remove a manual mark in **Hidden**. A visible follow-up can still identify a thread as answered.

**Can I undo a filter?**  
Turn it off in the toolbar or popup. Other enabled filters still apply. Click **ReplyLens** to pause them all.

**What if a filter gets something wrong?**  
The abuse and promotion filters use text patterns. They can misread quotations or miss indirect wording. Review the **Hidden** list and adjust the filters. If an issue keeps happening, [report it](https://github.com/kilrrrr/ReplyLens/issues/new) with your browser version and steps to reproduce. Please remove personal information first.

---

Made by [@kilrrrr](https://github.com/kilrrrr) | [@Ethanviann](https://x.com/Ethanviann)· ReplyLens is an independent project unaffiliated with X.
