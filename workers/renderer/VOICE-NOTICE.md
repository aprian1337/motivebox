# The built-in voice

The files in `voice/` are the model Supertonic 3, Copyright (c) 2026 Supertone Inc., under the
OpenRAIL-M License: https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE

They were converted to smaller numbers by the sherpa-onnx project. Motivebox changed one file:
`vector_estimator.onnx` also gives out where the model looks in the text, which is how Motivebox
knows when each word is spoken.

The license allows commercial use and hosting. It asks everyone who uses the model, or a service
built on it, to respect its use restrictions (Attachment A). Among other things the voice may not be
used

- to break the law, or to exploit or harm minors,
- to spread false information or personal data in order to harm somebody,
- to publish generated speech without making clear that it is generated,
- to defame, harass or discriminate, or to pretend to be a real person without consent,
- to give medical advice or to interpret medical results,
- to decide about people's rights automatically, or in law enforcement, immigration and asylum.

The code in `src/voice/` follows the published example of Supertonic, which is under the MIT License,
Copyright (c) 2025 Supertone Inc.
