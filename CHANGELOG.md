# Changelog

All notable changes to Voice are recorded here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Dates: dd/mm/yyyy.

## [Unreleased]

### Changed
- Skipping a question now goes through the engine (`VoiceCore.skipQuestion`) instead of the page
  reaching into the session to move the cursor. A skip with no interview open is refused, and a
  skip after the last question says there is nothing left to skip rather than silently doing nothing.
- The play page carries a build stamp in its footer (07/12/2026), so a stale copy is visible
  without opening developer tools.

### Removed
- A dead `noWords` variable in `addAnswer` that was computed and then not used; the answer's own
  `noWords` field is what the memoir and the page read.

### Tests
- `tests/sw-tests.js`: the worker is now run for real against a fake Cache API instead of being
  grepped. Install caches every shell file; with one file missing the install still completes and
  the rest of the shell is cached; activate deletes the older cache; a cached file is served from
  the cache; an uncached page gets the offline page, which names Voice and not another app; a POST
  is left alone. 15 assertions, wired into `npm test` and CI.
- 97 engine assertions (was 92): a skip advances the cursor, files no answer, keeps the speaker,
  is refused with no interview open, and reports the end of the bank.

### Fixed
- The offline shell named another app: the worker's header and its offline page told the reader to
  "Reopen Doc Diff from its home page". Both say Voice now, and the cache is bumped to `voice-v2`
  so the corrected shell replaces the old one.
- The shell was cached with `addAll()`, which is all-or-nothing: one missing file and the worker
  never installed, leaving the app with no offline shell and nothing saying why. Each file is
  cached on its own now, so the rest of the shell survives one 404.
- A second click on Record opened a second microphone stream and orphaned the first: the mic stayed
  live with nothing left able to stop it. Filing, skipping or beginning a new interview while the
  recorder ran left it running too, and the clip that arrived when it finally stopped was filed
  against whichever question was open by then. All four paths are now refused with the reason
  stated, and the recorder can only be running once.
- The engine split sentences with a lookbehind assertion, which is a SyntaxError on Safari before
  16.4 — and a syntax error in that file takes the whole engine with it: the page loaded and
  nothing worked. Rewritten without a lookbehind, same output.
- The voice card was not saved with the samples that measured it, so a reload restored the samples
  and then refused to draft ("Derive the voice card first"). The card is saved and restored with
  them; an older saved file without a card still loads.

### Added
- Export memoir + recordings (.zip): the memoir markdown and every clip still in memory in one
  file, with a manifest that names how many recordings were made in an earlier session and are no
  longer in memory, rather than pretending the zip is complete. Written with the vendored
  export-kit; no new dependency.

### Tests
- 92 engine assertions (was 85) and 65 in jsdom (was 43): the card survives a save, an old file
  without one still loads, no lookbehind in the engine or the page, the worker names no other app
  and caches per file, one click opens one microphone, filing and skipping while recording are
  refused, stopping stops the track, and the zip holds the manifest, the memoir and the clip.

## [1.0.0] — 25/11/2026

### Added
- A scripted interview bank: 24 questions across six chapters (childhood, work, family,
  migrations, recipes, sayings), asked in order, with no key and no model.
- Answers filed under their chapter with the words kept exactly as given; a clip too short to
  hold words is KEPT and marked "no words heard" rather than dropped.
- A memoir that prints the elder's words verbatim, prints only chapters that hold an answer, and
  names the chapters it left out.
- An audio companion that plays the same answer the memoir prints, because it is the same answer.
- A voice card measured from the person's own samples: sentence length, formality, contractions,
  polite words, repeated phrases. Too few samples or too few words is refused with the minimum named.
- Drafts written inside the measured bounds, with the neutral draft beside them, and tone that
  moves within the bounds rather than away from them.
- Refusals: a recording with no speaker named, nothing to file, an unknown chapter, an unknown
  tone or intent, a sample too short to model a voice.
- Corruption handling: an unreadable session is reported, offered for export, never started over,
  and the app says the audio in memory is untouched.
- If the save fails while a recording runs, the recording STOPS at once and the app says what it kept.
- PWA shell, CI (85 engine assertions + 43 in jsdom + page smoke), and the app-builder pipeline
  pinned to the canonical SHA for the EXE/APK/Linux release.

### Not built
- Speech-to-text: no on-device transcription exists in this estate. The recording is kept and played;
  the words are typed or pasted.
- The LLM that would shape follow-ups and write the memoir, and the LLM that would draft in your
  voice: the questions are a bank, the memoir is the elder's own words, and the draft is a rule.
