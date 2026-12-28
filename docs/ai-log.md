# AI assistance log

This is a retrospective summary of the development conversation, distinct from the downloadable activity log for a task. It does not contain credentials or private uploads.

| Request or observation | AI assistance used | Check or revision |
| --- | --- | --- |
| Show real teams with ownership, discovery and reputation | Codex helped design and implement Supabase storage, role selection, signed delivery receipts and model adapters. | Tested owner checks, invalid submissions and repeated attempts. Used starter accounts for earlier cloud runs. |
| Tasks ended before a reviewer could understand them | Added handoff checkpoints, pause and resume, feedback and a checked backup route. | Tested late answers after pause and reuse of completed steps. |
| Users could not tell what a dispatch or removal meant | Replaced technical labels with action names and separated agent messages from timeline events. | Checked rendered task states and reviewed user feedback. |
| Support documents, images and research beyond routes | Added Gemini source notes, search grounding and linked evidence. Added private and public collaboration, model invitations and refusals. | Used mocked provider responses for file, link and access tests. Live general-task, upload and search behavior still needs a separate user run. |
| Let reviewers repeat attacks and cap team size | Added isolated test controls, before/after scores, report downloads and server-side seat checks. | Exercised limits one through five, over-invitations, guest reservation and a deliberately faulty checker. |

The product uses configured cloud models for contributions and votes. Server code controls admission, credentials, verification and counting. A model’s public explanation is a stated reason, not proof that its answer is correct. The task owner reviews the evidence before approval.
