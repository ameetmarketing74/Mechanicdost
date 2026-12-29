# Play Store listings

Everything for both listings is in [`store/`](../store), one folder per app and language, in the layout that upload tools such as fastlane use. Nothing has been published.

| File | Goes in Play Console |
| --- | --- |
| `title.txt`, `short_description.txt`, `full_description.txt` | Main store listing. Hindi goes under Manage translations, Hindi (hi-IN) |
| `images/icon.png` (512 x 512) | App icon |
| `images/featureGraphic.png` (1024 x 500) | Feature graphic |
| `images/phoneScreenshots/1.png` to `8.png` (1080 x 1920) | Phone screenshots, in this order |
| `alt_text.txt` | Alt text of each screenshot |
| `youtube.txt`, `youtube-thumbnail.png`, `promo-*.mp4` | YouTube first, then paste the link in Preview video. The mp4 files are not in Git |

## Make them again

When screens change, take new pictures with `tools/screenshots/apps.mjs` for `en` and `hi`, then:

```sh
export SHOTS=screenshots                     # the folder with en/ and hi/
node tools/store/render.mjs                  # text, feature graphics, screenshots: about 30 seconds
node tools/store/video.mjs driver en         # one 30-second video; also driver hi, mechanic en, mechanic hi
node tools/store/check.mjs                   # Google's limits and banned words
```

Words, screen order and hidden amounts are in `tools/store/copy.mjs`. Demo amounts are covered by plain bars because the rates are placeholders. `render.mjs` stops with an error if an amount has moved out of its box, so look at the pictures after every layout change. Videos need ffmpeg and Python 3 with numpy.

## Keywords

From Google India search suggestions on 29 December 2026. They show what people type, not how often. Check real numbers in Play Console after launch.

| App | Main words | Also used |
| --- | --- | --- |
| Driver | truck mechanic, truck mechanic near me, truck breakdown | highway mechanic, truck repair, truck driver app, ट्रक मैकेनिक, हाईवे |
| Mechanic | mechanic job, mechanic jobs near me, truck mechanic jobs | truck repair, garage, tyre shop, ट्रक मैकेनिक, मरम्मत का काम |

Suggested category for both: Auto & Vehicles.

## Rules these listings keep

- No ranking, price, "free", "new", "best" or "download" words in titles, short descriptions or pictures.
- No invented users, ratings or reviews. The descriptions say that names and ratings in the pictures are examples.
- No arrival-time promise and no income promise. Repair warranty is given by the mechanic, not by MechanicDost.
- Mechanics are described as "ID checked", which is what the team does. Do not write "police verified" or "guaranteed".

## Before publishing

1. Confirm the first highway. Both descriptions say Delhi to Jaipur.
2. Publish the website first: the privacy page and the account deletion page must open. See [CONNECT.md](CONNECT.md).
3. Ask an accountant to check the bills and GST lines, because the mechanic listing mentions GST bills.
4. Turn on live online payment with Cashfree ([CONNECT.md](CONNECT.md), part 9), because both listings say bills can be paid online. If the apps go out before that, take the online payment lines out first.
5. Finish Firebase ([CONNECT.md](CONNECT.md)), and add Google Play's own signing key fingerprint once the app is in Play Console. Without it, sign-in fails for people who install from Play.
6. Make driver screenshot 4 and the driver video again. The ones here still show "The owner is told in the app and by SMS", and the launch is without SMS.
7. Prepare the reviewer's Google account, see below.
8. Add a support email. It is public on the listing.
9. A personal developer account made after 13 November 2023 needs a closed test with at least 12 testers for 14 days in a row before production.
10. Upload the videos to YouTube as Public or Unlisted, allow embedding, turn off ads, not age-restricted.
11. After Play gives the two app links, set `NEXT_PUBLIC_DRIVER_APP_URL` and `NEXT_PUBLIC_MECHANIC_APP_URL` on the website.

## Access for Google's reviewers

People sign in with Google, so a test phone number does not work. Make one new Google account only for the review:

1. Do not use a personal account, and leave 2-step verification off, so that no code is needed.
2. Sign in to the driver app with it, add a mobile number and a truck.
3. Sign in to the mechanic app with it, finish the profile, and approve its documents in the CRM. Otherwise reviewers cannot go online.
4. For each app, write the email and password in Play Console, App content, App access. Add in English: "Tap Continue with Google and choose this account."
5. Keep the account working after the review, because Google checks updates too. Never put the password in this repository.

## Messages between users

Google's [user generated content policy](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en) applies because drivers, owners and mechanics write to each other. For the content rating and any question from the review:

- Users can block each other: the menu at the top of the chat, "Block this user". Undo it in Profile, Blocked people.
- Users can report a person (same menu) or one message (the flag next to it). Reports arrive in the CRM under User reports, where staff can hide the message and close the account. Somebody has to read them every day.
- Nobody can write before accepting the terms, which say what is not allowed. The website with `/en/terms` and `/hi/terms` must be online.

## Data safety answers (draft)

Based on the code today. Check it again after SMS, calls and maps are connected, because those services can add answers. All data is sent over HTTPS once the API has its real address, and people can ask for deletion in the app and on the website.

| Data | Driver app | Mechanic app | Why |
| --- | --- | --- | --- |
| Approximate and precise location | Yes | Yes | Find and reach the truck |
| Name, phone number, user ID | Yes | Yes | Account, and contact during a job |
| Email address (of the Google account) | Yes | Yes | Signing in, account help |
| Address, other personal info (ID and address proof) | No | Yes | Checking mechanics |
| Photos | Optional | Yes | Fault, work, bills, profile, truck papers, ID documents |
| Contacts or other people's details (name, phone, truck number) | Optional, the owner's number | Optional, their own customers | Sending and keeping bills |
| Voice recordings | Optional | Optional | Voice notes |
| In-app messages | Optional | Optional | Chat during a job |
| Purchase history (repairs and bills) | Yes | Yes | Job record, and whether a bill was paid online or in cash |
| Other financial info (UPI ID, GST number, commission, expenses) | No | Yes | Paying the mechanic, bills, monthly account |
| Device or other IDs (notification token, Firebase installation ID) | Yes | Yes | Job alerts |

For how people create an account, choose OAuth (Google). The app never gets the Google password. Firebase sign-in also records the IP address and app version for security, as Google lists in its [Play data disclosure](https://firebase.google.com/docs/android/play-data-disclosure).

Drivers and mechanics see each other's details during a job because they asked for that job. Card, UPI and bank details for online payment are typed on Cashfree's page in the browser, not in the app. Cashfree gets the bill amount and the mobile number on the job. No advertising and no sale of data. The mechanic app also needs the foreground service (location) declaration, with a short screen recording.
