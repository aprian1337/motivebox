# Motivebox Domain Glossary

Canonical domain vocabulary shared across product, design, backend, frontend, rendering, and tests.

---

### API Key
A secret that lets another program work in one Workspace, with at most the rights of an editor. It is shown once.

### Asset
A stored media file (image, character turnaround sheet, transparent character sprite, narration audio, background music, sound effect, or exported video) owned by an Organization and optionally scoped to a Project.

### Billing Mode
The commercial execution mode recorded on a usage cost event: `local` (personal local deployment), `personal_dev` (local development testing), `managed` (Motivebox-managed AI billed in Credits), or `byok` (executed with customer-owned provider credentials).

### Cast
Everybody who can be heard in a Story: its characters, each with a name, a look and one of our own voices with a pitch and a pace, and the narrator. The next Story of the Project starts with the same Cast. A character of a Cast is only described in words, different from one in the Character Bible, which has approved pictures.

### Character Bible
A versioned character specification inside a Project Identity defining visual traits, role, personality, locked turnaround reference sheets, and approved expression/pose sprites.

### Creative Learning
The record of how a creator changes generated work, and the Identity Suggestions made from it. It never changes an identity by itself.

### Credit
Motivebox's prepaid consumption unit (base retail anchor: 1 Credit = Rp 200) consumed by Managed AI operations and PAYG final cloud renders.

### Credit Hold
Credits set aside in the wallet when a Job starts, at the price the creator saw. They are used when the Job finishes and returned in full when it fails or is canceled.

### Credit Pack
A one-time purchase of Credits by QRIS, bank transfer or card (Starter, Creator, Pro or Studio Pack).

### Experiment
A tool in Labs that a Workspace turns on for itself and that may still change.

### Gift
What a Promotion hands to one Workspace: Promo Credits or days of a pass to open, or a lower price that counts by itself with a purchase. A Workspace gets each Promotion at most once.

### Identity Suggestion
A proposed change to a Project Identity, made when a creator made the same edit in at least three recent episodes. Accepting it creates a new identity version; dismissing it hides it until newer episodes show the same edit.

### Job
An asynchronous, durable unit of pipeline work (research, scripting, voice synthesis, visual generation, or video rendering) tracked with retries, idempotency, progress, and crash recovery.

### Level
How clever, and how dear, the AI for one Stage is: Saver, Balanced, Smart or Best. An operator puts a model behind each, a creator picks one per step.

### Organization
The top-level tenant, billing, and ownership boundary that holds Projects, Assets, Credit Wallets, Studio Pass subscriptions, and members.

### PAYG (Pay-As-You-Go)
Motivebox's zero-subscription purchasing track where creators buy prepaid QRIS/VA Credit Packs for Managed AI and cloud rendering, subject to 1 active Project, 2 GB storage, 90-day rolling asset retention, and 12-month rolling credit validity.

### Project
An independent channel, show, or brand workspace inside an Organization. Different Projects never share identity settings automatically.

### Project Identity
The versioned creative direction owned by a Project, combining Character Bible, Visual Style Bible, Voice Bible, Storytelling Bible, Content Rules, and Style Locks. Every Video binds to an immutable Project Identity snapshot so future edits never silently alter past videos.

### Promo Credit
A Credit that was given, not sold. It is kept apart from the regular balance, ends on its own date, is used before regular Credits, soonest ending first, and never counts as money received.

### Promotion
Something an operator gives to an audience for a time: Promo Credits, days of a pass, extra credits with a pack, or a discount. It goes out once, to everyone who joins the audience while it runs, or by a code.

### Render Artifact
A finished exported video file (such as a 1080p MP4) produced from a specific Video Version and Scene Document.

### Review Link
An address that shows one episode as it is saved now to people without an account, until someone closes it. They can leave Review Notes.

### Review Note
What a client or colleague says about a moment of an episode, or their approval of it.

### Run
One order that makes everything an Episode still needs, Stage by Stage.

### Scene Clip
A short silent video made by a video model that fills the frame behind one scene, in place of its drawing.

### Scene Document (`SceneDocumentV1`)
A strict, versioned, declarative JSON specification describing canvas geometry, locked style tokens, audio tracks, word-level captions, and ordered scenes using allowlisted motion-graphics templates. Never contains executable source code.

### Studio Pass
Motivebox's prepaid platform access (Editor, Pro, or Studio Pass) for a month or a year. It never renews by itself, and it unlocks BYOK credentials, multi-project workspaces, permanent storage quotas, included monthly cloud render minutes, and bonus credits on Managed packs.

### Logo
The mark of a channel, uploaded to a Project and shown in a top corner of its episodes. The Project Identity says which logo new episodes start with. Different from the watermark, which Motivebox puts on trial exports.

### Sound Effect
A sound at a moment of one scene, from the bundled library or computed from a description that AI wrote. At 0 dB it is as loud as the voice, and under a spoken word it is turned down. In a layout a transition brings its own unless the scene goes out quietly.

### Soundtrack
All Sound Effects of an episode, laid by AI in one go: it reads the whole film with what happens in each picture, and nothing limits its choice. The last step of a Film, and a button under Music for any episode.

### Film
An episode that AI edited itself: it writes one World and then every scene in code, looks at pictures of each and corrects it. The other way is to fill the layouts with Camera Footage.

### World
What the scenes of a Film share: characters, places and materials, as functions that every scene can draw with. A scene can also draw the picture of the scene before it, and so make its own transition.

### Look
Colors, type, backdrop, texture and a sentence on how things are drawn. 132 come with Motivebox, in eight kinds (`apps/studio/src/lib/looks/`), and people can keep their own. They are written for Motivebox from general knowledge of each craft, not taken from another collection.

### Camera Footage
A clip or a photo made by somebody else, from a free library, behind a scene. Wikimedia Commons and NASA always work, Pexels and Pixabay when the server has their keys. The server keeps a copy with its Footage Credit. Different from a Scene Clip, which AI makes.

### Direction
The way an episode is told: how the script is written, how long pictures stay, what they are, how they change and what the captions look like. There are ten, each with a guide in `backend/crates/motivebox-core/src/modes/`. It is settled before the script is written: by the creator, or else by AI, which avoids what the last episodes used. Different from a Look, which sets colors and fonts.

### Footage Credit
Who filmed a clip, its page, its library and its license. Kept with the file and offered for the video description.

### Own Media
A clip or photo the creator uploads. It belongs to the Project, so every episode can show it. The renderer first turns a clip into a silent H.264 file of at most a minute.

### Story
An episode in the `story` Direction, in which characters speak for themselves. Its script has a line for each turn: `@Kiki: Who is there?` is said by Kiki, `> The door opens` is an action that nobody says and that gets its own silence, and a line without a mark belongs to the narrator. No sources are looked up for it.

### Shot
One clip or photo behind a Scene. A Scene has up to five, which share its time evenly.

### Refused Text
A text that the content check did not let through, kept for an operator who can overrule the check.

### Take
One recording of the words of a single Scene: said by the voice of the Project, spoken into a microphone, or uploaded. It replaces that stretch of the narration.

### Topic Idea
An episode that a Project could make next, proposed from web searches: a question, facts with their sources, and a Potential. The creator keeps it, dismisses it, or makes an Episode from it.

### Potential
A number from 0 to 100 that compares Topic Ideas with each other. The server adds it up from six rated factors, each with its reason. It does not predict views and uses no YouTube data.

### Translation
A Video that says another Video in a different language, over the same scenes and drawings. It has its own script, narration and exports.

### Video
An individual production inside a Project, linked to an immutable Project Identity version and tracking its current production stage.

### Video Version
An immutable snapshot of a Video's working creative materials: cited research, script, narration audio with word timestamps, and validated Scene Document.

### Webhook
An address of a customer that gets a signed message when a Job or a Run ends.

### YouTube Channel
The channel a Project uploads its exports to, connected with the creator's own Google permission. A project has at most one.
