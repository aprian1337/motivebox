# Motivebox design system v9: "In motion"

Tagline: **Make ideas move.** The interface is quiet and white. The color and movement come from the videos people make and from Raka, the starter host.

Tokens live in `packages/ui/src/tokens.css`. Home page styles are in `home.css`, Studio styles in `studio.css`. When this file and the code disagree, fix one of them in the same change.

## 1. References

The design follows existing products on purpose. Copy how they solve a layout or an interaction, never their logos, artwork or text.

| Reference | What we took |
| --- | --- |
| [Jitter](https://jitter.video) | White canvas, near-black ink, weight 800 headlines with tight tracking, black pill buttons, moving rows of colorful previews, feature section that stays pinned while the picture changes, motion of 120, 240 and 520 ms |
| [Rive](https://rive.app) | Huge display type on the left with a large live character on the right who breaks out of the frame, letters that gain weight one by one, arrow that slides 4px on hover, saturated colors only inside animated content, dark band between light ones |
| [Descript](https://www.descript.com) | Script beside the canvas, clicking a word moves the playhead, scene settings on the right, timeline with waveform and words along the bottom, split at the playhead, Ctrl or Cmd + K, export at the top right, library with a left sidebar |
| [CapCut](https://www.capcut.com) and CE.SDK | Icon and label dock on the far left, scene tools in the timeline bar, play button in the middle, bottom bar on phones |
| [Linear Triage](https://linear.app/docs/triage-intelligence) | Suggestions that wait for accept or decline, each one with the reason it was made (Identity, "Learned from your edits") |
| [vidIQ Daily Ideas](https://support.vidiq.com/en/articles/7993395-personalized-and-customized-video-ideas) | Ideas made for one channel, a level that compares them instead of a promise, Save and Dismiss that steer the next ones, tabs to find both again |
| Teleprompters: [Descript](https://help.descript.com/record/record-with-descript-s-built-in-teleprompter.md) and [Voice Teleprompter](https://apps.apple.com/app/id1084234301) (read about, not measured) | Reading the script while recording into it, words that move while a voice is heard and wait in a pause, words that were said step back (recording booth) |
| Plan reviews of [HeyGen Video Agent](https://www.heygen.com/video-agent), [Google Vids](https://workspace.google.com/products/vids/) and [InVideo AI](https://invideo.io) (read about, not measured) | A prompt or a suggestion starts a video, what will be made is shown once before it costs anything, and changes are asked for in the same words afterwards |
| Account connection of [Shopify](https://polaris-react.shopify.com/components/deprecated/account-connection) and [WorkOS](https://workos.com) | Name and state on the left with one button on the right, the account that is connected, a clear result after coming back, a question before disconnecting that says what it does not undo |

The research used published design breakdowns and product documentation. Check the live product before copying something new from it.

## 2. Principles

1. **Show the film.** Pictures of videos are real output from the templates in `packages/compositions`, never mockups. Re-render the home page clips with `scripts/dev/render-showcase.mjs`.
2. **Color belongs to the film.** Controls are ink on white. One blue marks selection, focus and the playhead.
3. **One filled pill per screen.** It is the next thing to do. Everything else is a gray pill, an icon or text.
4. **Motion explains.** It shows what changed or what the product does. Nothing loops in Studio except work in progress.
5. **Direct manipulation first.** Drag the cut, click the word, press the scene. A form field is the second way.

## 3. Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#ffffff` | `#131216` | Page |
| `surface` | `#ffffff` | `#1c1b20` | Dialogs, active segment |
| `muted` | `#f2f1f3` | `#28262d` | Fields, quiet buttons, stage behind the video |
| `ink` | `#19171c` | `#f6f5f8` | Text, primary pill |
| `ink-secondary` | `#55535a` | `#bebbc6` | Supporting text |
| `ink-muted` | `#6e6c74` | `#9a97a3` | Placeholders, ruler |
| `line` | `#e5e4e7` | `#322f38` | Dividers |
| `accent` | `#2f6fff` | `#6d9bff` | Selection, focus, playhead word |
| `accent-text` | `#1d57d8` | `#9dbcff` | Text buttons |
| `ok`, `warn`, `err` | `#14794c`, `#8f5a00`, `#c22f2f` | `#63d6a0`, `#fcc24c`, `#ff8f8f` | Status text |
| `night` | `#19171c` | `#19171c` | Ink on film colors, floating bars |

Film colors, the same in both themes: yellow `#fcc24c`, pink `#ff6da6`, green `#4cc38a`, violet `#b593ff`, blue `#3a7bff`. They fill panels behind the host, blank covers and home page scenes, always with `night` text on top. They never color a control.

Light is the default. A visitor's switch is remembered. No gradients, no glass, no glow. The only shadow is under dialogs and the export popover.

## 4. Type

- **Display:** Hanken Grotesk Variable, 800, tracking -0.03 to -0.05em, line height 0.88 to 1.1. Hero up to 200px, section headings 40 to 72px, panel titles 20px.
- **Interface and body:** Geist Variable, 14 to 20px. 400 for text, 600 for controls, 700 for names.
- **Numbers that move:** Geist Mono Variable. Timecode, percentages, hex values, model ids.
- Videos have their own font pairings, chosen in Style.

## 5. Shape and layout

- Radius: 8 for fields and icon buttons, 14 for cards and picked rows, 24 for dialogs, covers and clips, 32 for large panels, full for pills. Marks smaller than 20px may use 4.
- Page width 1280px with 32px gutters, 20px on phones.
- Editor columns: dock 76, panel 316, stage, settings 300. The timeline spans the bottom. Below 960px the dock becomes a bottom bar and one panel shows under the timeline.
- An episode with chapters gets a strip with their names above the scenes and a list of them next to the clock. On phones that list is an icon.
- Checked widths: 390, 768, 1024, 1440. No sideways page scroll at any of them.

## 6. Motion

| Duration | Use |
| --- | --- |
| 120 ms | Hover and press |
| 240 ms | Panels, menus, active states |
| 320 to 520 ms | Dialogs, color changes, pinned pictures |
| 520 ms | A new look wiping over its frames |
| 760 ms | The box that opens a theme or Studio |
| 900 ms | Hero letters, once |

Ease `cubic-bezier(0.22, 1, 0.36, 1)`. Things that pop use `cubic-bezier(0.34, 1.56, 0.64, 1)`. Raka blinks and follows the pointer. Clips play only on screen, and every loop on the home page can be paused with its button. The wall of clips keeps moving under the pointer; with reduced motion it stands still until its play button is pressed. With reduced motion, everything shows its finished state.

- **The box opens the page.** Switching the theme, and entering Studio from the home page, happens inside the box of the logo: it grows out of the pressed button with a quarter turn, its edge in `--mb-mark-box`, until it covers the screen (`revealFrom` in `packages/ui`). Keep it for these two. Smaller changes get smaller motion.
- **Something picked, something moves.** The white pill of a segmented control slides to the picked button, a new look wipes over the frames on the home page, prices rise when the currency changes, and details open to their height.
- **Pages of Studio** settle in over 240 ms.
- Presses always go through while something moves, and browsers without view transitions change at once.

## 7. Components

- **Buttons:** `.mb-btn` gray pill, `.mb-btn-primary` ink pill, `.mb-icon-btn`, `.mb-text-btn`. 40px high in Studio, 48 for the main step, 44 minimum on phones.
- **Fields:** filled with `muted`, a line on hover, a 2px accent ring on focus. The label sits above.
- **Looks:** always shown by a picture that was drawn in them (`LookPicker`).
- **Scene stills:** `SceneStill` and `SceneThumb` draw real frames, and only near the screen. Only one live `Player` per page. Templates use 2D transforms only: `translate3d`, `translateZ` or `will-change` inside them costs about 75 MB per layer on a phone, and Safari then closes the page. `scripts/dev/check-memory.py` checks this.
- **One scene again:** "Say this again" stands under the words of the open scene and opens in place: the words as a field, then the voice of the project, the microphone or a file. A recording of one's own is heard before it is used. While a scene is recorded, a line in its place says so and everything else keeps working.
- **Recording booth** (`components/booth/`): the creator reads the narration from the screen, one part of at most 34 words at a time. The booth and its door in the Narration step wear the look of the episode (`boothColors` swaps a color that cannot be read), because this is the film and not a tool. The host stands beside the words and speaks with the voice that is heard: the starter host moves his mouth, a drawn one changes from calm to explaining. The marked word looks like a caption. It walks on while a voice is heard, waits in pauses and learns the pace of the reader. It goes by loudness alone, so no sound leaves the browser for it.
- **Strip of the booth:** the whole narration as one row of blocks, as wide as their words. An empty one has a dotted line, a recorded one its real sound, and the one being read fills up. Pressing a block goes there. The record button (`#e5322d`, on every look) is the only control with a color of its own. "Next part" ends one take and starts the next without counting down again. The ink pill is "Next part" while recording and "Use it" when every part is there.
- **Takes** stay in the browser for 14 days, also after they were used, so one part can be read again later. A problem (too quiet, crackling, a loud room) is said under the strip with what to do, and never blocks.
- **Ideas:** a ranked list beside the open idea, from 1200px. Below that they take turns. Each idea shows its number, its level, six ratings as bars and the reason for each one. The cover is a real frame in the project's look. The number never stands without the line that says it does not predict views.
- **Direction:** chosen in the Brief, because the script is written for it. One row says what is chosen, with its picture, and opens in place to the list, beside an example of the marked one. The ten examples are one narration directed in ten ways, rendered by the real renderer (`scripts/dev/showcase/directions.mjs`). An example plays once when it is picked or pointed at, and rests on its last picture.
- **Cast of a story** (`components/story/CastPanel.tsx`): above the script, one row for each character and the narrator: a round button to hear them say their first line, the name, the voice in words and the look. "Change" opens the row in place, one at a time: name, look, the ten voice tiles, pitch and pace. A new name also changes in the script. A character with lines cannot be removed.
- **Script of a story** (`components/story/DialogueLines.tsx`): written like a screenplay. The name stands in a narrow column and is a list to choose from, the words stand beside it. Names of characters are bold, the narrator and actions quiet, actions italic. Enter starts the next line and hands it to whoever spoke before. Pasted dialogue finds its characters. Listen and remove show on the line under the pointer or the cursor, and always on touch. On phones the name stands above the words.
- **Footage:** a panel of its own in the editor, for the open scene, with the free library and the creator's own files as two tabs. The shots of the scene stand above them as small stills with a number, and the marked one is the one a choice replaces. An upload shows its percentage, and a problem stays beside its file.
- **Examples:** covers that play under the pointer, upright ones first and wide ones in rows of two. An example opens on its own page: the video, one button that makes a copy, then how it is made, with every sentence as a way into the video. The copy takes the look and the host of the project and has no voice yet, so it cannot be posted as it is.
- **Account and workspace:** two places, never mixed. The workspace stands at the top of the sidebar, and its switch shows only for people with more than one. The person stands at the foot of it: initial, name and email in one row that opens upward to "Account settings" and "Log out". On phones the initial sits at the top right, beside the theme. The same place as in Claude and ChatGPT.
- **Languages:** Studio speaks English and Indonesian, and starts in the language of the browser. The switch stands at the foot of every page, with each language in its own words. Indonesian says "kamu", keeps words that creators use anyway (footage, host, shot, thumbnail) and is written fresh, not word for word. Leave a third more room for it than English takes.
- **Free library:** Clips or photos. Upright stills in two columns (one for wide episodes) that play under the pointer or the keyboard. The library, the author and the license are always named, with links. A find whose author has to be named says "Credit" in its corner. Type on footage is white over a light dark shade with a soft shadow, whatever palette the episode has.
- **Tiles:** radio buttons that show what they do, 64px tall, radius 14, with the name below. Caption styles show two words in the episode's own colors with the second one being spoken, footage colors show one photo through each filter. The picked tile has the ring of the looks.
- **Sounds of a scene:** a row each in the scene settings, with the sound, a button to hear it, where it starts, its level and its pitch. A press on its name opens the library: twelve groups, or a search in both languages, each sound with a button to hear it and one to use it. A new one starts at the playhead and is heard at once. Under Music, one button has AI choose all sounds of the episode anew.
- **Looks:** 132, each shown by a small picture drawn in it, with the name below, so that nobody has to guess from a name or two colors. The pictures come from the real renderer (`scripts/dev/render-looks.mjs`) and load only near the screen. A search and a list of eight kinds stand above them, twelve show first and 24 more with each press. Looks that people made stand in front, on cards of their own backdrop, colors and type. A look also says in words how things are drawn, which AI reads and the layouts do not. Two looks have to differ in how they are drawn, never only in color.
- **Prompt box** (`PromptBox`): the first thing under Episodes. One field, with an example as its placeholder, and suggestions below: the saved ideas of the project, or starters. A suggestion fills the field and can still be changed. Finding a topic and working step by step stand below as quiet links.
- **Summary before a video** (`MakeSummary`): one dialog with everything that decides the video and its price: the prompt, the look with "Change", the voice, the length, the shape, and one model for the whole video with the price of each. The switch "See one scene first" stops after a sample. The button says what is made and what it costs. Until there is a script, the line under it says that the price is an estimate. The same dialog finishes a video that began step by step.
- **Prompt screen** (`PromptWorkspace`): the conversation on the left, the video on the right, above it on phones. While AI works it lists the steps and can be stopped. A sample asks one question, "Like it?", with the price of the rest. A finished video offers changes to ask for. The newest message is shown from its first line.
- **Draft bar** (`DraftBar`): above the preview in the editor for as long as the video is not made. It says that these are only words or only one scene, and holds the one ink pill. Export stays gray and says the same. An episode in the list says "Not made yet" as well.
- **Film card:** what will be made, as numbered scenes under footage, mixed and drawn. Under it, quietly, the cheap way with camera footage only. The button that makes the video is in the draft bar.
- **Timeline of a film:** when AI edited the episode, its edit is the source and the timeline only shows it: scenes, their sounds as dots, silence as a bar and a diamond where a scene draws its own way in. No cut handles and no tools, only a button that asks for a change to the scene at the playhead. Episodes from layouts keep every tool.
- **Logo:** in the strip above the type, left or right, at most 10% of the short side tall upright and 6.4% wide, so it never covers a headline. The progress bar runs along the top edge, because players put theirs at the bottom.
- **Drawings:** a panel of its own for the open scene. Without a drawing it holds the request, the price on the button and ten examples that play under the pointer. With one it holds, in this order, the words and colors to edit for free, the request for a change, earlier versions with the words they were asked for, and the way back to the layout. A part of the picture is pointed at in the preview or picked from a list of names, and becomes a chip on the request. A field that gets the focus moves the playhead to where its words are seen. While AI works, the three steps are listed and the button is gone.
- **Publish page:** the third step of an episode, built like Write: parts from top to bottom with a list of them on the left. The check comes first and its title says what is left, such as "1 to change, 2 to look at". There is no score and no promise about earning. Each finding says what was seen, why it matters, shows the scenes as stills that open in the editor, and has one button that leads to the fix and one that says it is fine. What passed is said in one line. Only "Change this" has a color.
- **Thumbnail:** the large picture is the real one, drawn by the same code as the file, and the small one below shows it at the size of a list. Words are colored by pressing them.
- **Shorts:** each moment has its upright opening beside the title and the first line, which change the still while they are typed.
- **Google button:** `.mb-btn-google` above the form it replaces, with a line that says what the form is for. Google sets its colors, mark and words ([guidelines](https://developers.google.com/identity/branding-guidelines)). The ink pill stays with the form.
- **Setup steps:** numbered rows with one task each, links that open the right page at the other service, and exact values to copy. The form sits in the step where its values appear (console, Services, Google).
- **Passwords and keys:** always `SecretInput`, never a bare password field. The eye at the end of the field shows what was typed, keeps the cursor where it was, and names what it does ("Show password", "Hide password"). Sending the form hides it again.
- **Pages that set up a service** (console): whether it is on and who saved it, then the numbered steps with links to the exact page of the service, and the fields as the last step. A saved secret shows as "In use, ends with abcd" in the empty field, and leaving it empty keeps it. The service checks the entry before anything is stored.
- **Level picker** (`LevelPicker`): beside the button of every step that uses a text model, never above it. It works like the model menus of ChatGPT, Claude and Cursor: a quiet button with four signal bars and the name, and a menu with what each level is good for, its model in mono and its price. "Usual" marks the default. The price on the button of the step follows the choice. Pictures have one level for the whole video, in the bar above the preview, and never one for each scene.
- **AI models** (console): four rows of levels first, then one line per step with the four levels side by side. The price of a model stands under its field.
- **Prices on the home page** (`components/home/Pricing.tsx`): first what one video takes, as a receipt that follows the length and the voice picked beside it, then the packs, other tools with links to their prices and the date they were read, and the passes last. Prices of ours come from `prices.json`.
- **Class names:** never start one with `ad`, `ads`, `banner` or `sponsor`. Ad blockers hide such elements, and `ad-code` once took the code field out of the console. The console's own classes start with `con-`.
- **Connections:** one row for each outside account: a gray square mark, the name, what it is for, then a dot with the state in words and the account behind it. Buttons sit on the right. The result of a press stays in its row. Only a missing OpenRouter account has the ink pill. A key can be pasted, but that is the small way.
- **Gifts** (`GiftPanel`): a yellow panel with Raka surprised, what is in it in words, and one ink button. Opening it turns the same panel green, with what was added. One gift stands on the screen at a time, and as long as one waits, the button that buys turns gray. Offers that count by themselves are a plain yellow line above the prices, with the old price struck through.
- **Promo banner** (`PromoBanner`): the first thing on every page of Studio, except Credits, while a gift or an offer waits. A slim yellow strip with Raka at the left (not on phones), one white button and a close button. A gift opens right there and turns green. A closed offer stays away, a closed gift comes back with the next visit, and the yellow mark beside "Credits" in the menu stays either way. One strip at a time: a gift first, then a gift in another workspace, then the offer that ends first. The dialog for missing credits shows a waiting gift above the packs.
- **Credits with parts** (`Lots`): promo credits and regular credits as rows in the order they are used, each with its end date. Without promo credits there is only the one sentence.
- **Planner** (console, Promotions): the choices on the left and a summary that stays in view on the right: who it reaches, the most it can cost, the margin that is left. The launch button lives in the summary.
- **Emails** (`email.rs`): a white card with radius 24 on `muted`, a header on a film color, the subject as an 800 headline and one ink pill. Raka stands in the header when people do something together: yellow for a welcome, violet for notes, green for an approval. Money, passwords and notices get only the yellow band with the logo. Facts such as an order number stand in rows under the text, and a link that works once is also written out. The foot says why this person gets the message. The logo is part of the picture, so dark mode in a mail app cannot turn it around.
- **Empty states:** `Welcome`, with the host on a film color and one button.
- **Long work:** the button says what is happening, a meter shows progress, and the rest of the screen stays usable.

## 8. Words

Say what happens, in short sentences and everyday words. Name buttons after their result ("Record narration", "Match them"). Errors say what went wrong and what to do. English only, no em dashes, no all caps, no "Get started" or "Learn more". Never claim something the product does not do yet.

## 9. Brand mark

An m drawn by a box that hops twice and lands a little tilted (`BrandMark`, `assets/brand/`), with "motivebox" in lowercase Hanken Grotesk 800 beside it. The box is the idea, the m is its path: "Make ideas move".

- **Color:** ink m with a `#2f6fff` box on light, `#f6f5f8` m with a `#fcc24c` box on dark (`--mb-mark-box`). The app icon is the ink m and blue box on film yellow. One color only: use the mono symbols.
- **Size:** beside the wordmark the mark is 0.95 times the font size. The favicon uses an upright box, because the tilt blurs at 16px. After a change to the logo, run `scripts/dev/render-brand.mjs` and raise the `?v=` number of the icons in both `index.html` files, because browsers keep an old icon for as long as its address stays the same.
- **Studio:** the same lockup, then a 1px `line-strong` divider and "Studio" in weight 500, `ink-muted`. Used inside Studio; the home page says only "motivebox". Later products follow the same pattern and never get their own mark.
- **Motion:** the box hops once when the page opens and again on hover. It loops only while Studio is opening. The keyframes in `mark.css` are sampled from the path of the m, so change both together.
- **Never:** a gradient, an outline, another tilt, or the box in a different place.

## 10. Accessibility

WCAG AA contrast in both themes, visible focus everywhere, every pointer action also on the keyboard (arrow keys move the playhead and the cuts), 44px targets on phones, live regions for saving and progress.
