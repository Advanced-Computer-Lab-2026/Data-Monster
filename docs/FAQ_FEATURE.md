# FAQ Button Feature

## Overview

The FAQ button sits beside notifications in the dashboard header. It opens a page of quick answers, lets students submit a question anonymously, and lets staff respond or report inappropriate pending questions. Published answers become part of the shared FAQ. Admins have a separate **FAQ reports** review page; they do not get the student FAQ button.

## Who can do what

| Role | FAQ access and actions |
| --- | --- |
| Normal student | Sees general FAQ articles and answered questions published to all students. Can submit a question and see its reply in **My questions**. Questions go to coordinators. |
| Advising student | Sees general and advising-only answers. Can submit a question and see its reply in **My questions**. Questions go to all advisors and coordinators. |
| Advisor | Sees advising students’ questions. Can answer with visibility set to all students or advising students only, and report a pending question with a reason. |
| Coordinator | Sees student questions. Can answer with either audience, report a pending question, or delete a pending or answered question. |
| Administrator | Uses **FAQ reports** to see the student’s name and email, question, reporting staff member, and report reason. Can approve or reject reports. Admins do not have the FAQ button. |

## Report review

Reporting a pending question requires a reason of 5–250 characters. It removes the question from advisor and coordinator inboxes and adds it to the administrator’s reports list. Approval sends the student an in-app notification asking them to contact the Dean’s office to arrange a disciplinary meeting. Rejection records the outcome and does not notify the student. Both decisions require confirmation and remain visible in report history.

## Demo data

Run `node scripts/seedFaqDemoData.js` from the `server` directory to add example FAQ activity using existing database accounts. The script selects two active normal students and two active advising students, plus an active advisor and coordinator. It adds two pending student questions for each student type, two all-student answers, two advising-only answers, and two reports for each outcome (awaiting review, approved, and rejected). Approved examples receive demo disciplinary notifications.

The seed is repeatable: each run replaces only its own `faq-demo-v2:` sample records and uses deduplicated notifications. It fails with a clear message if the database lacks the required account types.

## Presentation grading points

### Feature value — How does it benefit stakeholders?

Students get quick answers to common scheduling and advising questions, can ask anonymously when the answer is missing, and can follow up on their own question history. Advisors and coordinators can reuse answers and choose who can see them. Coordinators can remove inappropriate or outdated questions, while admins review reports and decide whether a student needs disciplinary follow-up.

### Business value — How does it benefit the university?

The FAQ reduces repeated support questions and gives students a consistent source of scheduling guidance. Audience controls let staff share general guidance broadly while limiting advising information to advising students. The report and review flow provides a traceable moderation path for serious issues.

### Creativity — What is distinctive about it?

The feature joins a searchable-style FAQ, anonymous question submission, personal response history, audience-specific publishing, and a staff-to-admin report workflow in the scheduling portal. It supports normal and advising students differently while keeping one familiar interface.

### Demo execution and storytelling — How should the journey be shown?

1. Sign in as a normal student, open FAQ, expand a quick answer, then submit a short question.
2. Sign in as a coordinator, answer that question and publish it to all students.
3. Return to the student FAQ and show the published answer and the private response history.
4. Show an advising-only answer in an advising student account, then show that it is absent from a normal student account.
5. Report a pending question with a reason, open **FAQ reports** as admin, and approve it to demonstrate the student notification. Mention that rejection preserves the report record without sending the disciplinary notification.

