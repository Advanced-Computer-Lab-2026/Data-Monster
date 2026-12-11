# Group Chat Feature

## Overview

The dashboard header includes a group chat button beside FAQ and notifications. The button opens the chat room available to the signed-in user. Chat updates use five-second polling rather than WebSockets.

## Chat rooms and access

| Room | Members | Button behavior |
| --- | --- | --- |
| Student group chat | Normal students and advising students | Opens the shared student room. Both student types can read and send messages. |
| Staff group chat | Advisors, coordinators, and administrators | Opens the shared staff room. All three roles can read and send messages. |

The API checks role access on every list, send, and delete request. Student accounts cannot access the staff room, and staff accounts cannot access the student room.

## Messages and refresh behavior

Student chat messages are stored in the `StudentChatMessage` MongoDB collection. Staff chat messages are stored separately in `StaffChatMessage`. Each message stores its text (up to 250 characters), sender account, sender display name, sender role, and creation time.

When a chat opens, the page retrieves the full history from its room’s collection. While open, it silently reloads the message list every five seconds so newly sent messages appear without a page refresh. Messages are displayed with the sender name, time, and (in the staff room) role.

## Deleting messages

Users can delete their own messages. Administrators can also delete any message in the staff room for moderation. Deletion requires confirmation and permanently removes the message from the database and the displayed chat history.

## Implementation locations

- Frontend page: `client_final/src/pages/GroupChat.jsx`
- Frontend styles: `client_final/src/pages/GroupChat.css`
- Student and staff message models: `server/models/StudentChatMessage.js` and `server/models/StaffChatMessage.js`
- API routes and controller: `server/routes/chatRoutes.js` and `server/controllers/chatController.js`
- API prefix: `/api/chat`

## Presentation grading points

### Feature value — How does it benefit stakeholders?

Students can share quick questions and useful updates with peers in one room. Advisors, coordinators, and administrators have a separate room for staff coordination. Sender names and timestamps make the conversation understandable, and users can remove their own accidental or outdated messages.

### Business value — How does it benefit the university?

The two rooms reduce reliance on scattered informal channels and keep student conversation separate from staff coordination. The university can offer lightweight communication without adding WebSocket infrastructure. Role checks protect each room, and database storage preserves chat history across sign-ins.

### Creativity — What is distinctive about it?

The feature provides two role-separated group conversations inside the scheduling portal, backed by separate message collections. Five-second polling gives near-live updates using the existing REST API, while server-side permissions govern room membership and message deletion.

### Demo execution and storytelling — How should the journey be shown?

1. Open the student group chat as a normal student and point out the sender name and message history.
2. Send a short message, then show it arriving in an advising student account after the automatic refresh.
3. Delete the sender’s own message and show it disappear from the shared room.
4. Open the staff group chat as an advisor, send a message, and show it from a coordinator or admin account.
5. Highlight that the two rooms have separate histories and that student accounts cannot access the staff room.
