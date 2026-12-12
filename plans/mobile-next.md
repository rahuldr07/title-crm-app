# Mobile app: what to build next

Every item in More now opens a real screen. These are the features I'd add next, most useful first.

Built so far: one search box on Home, petty cash entries with a receipt photo, and the Face ID or fingerprint app lock. The receipt photo stays on the phone until the API takes an upload; the entry is saved with its receipt marked. Also built: the side menu for each role, the Team screen with assigning, and the mailbox Inbox with its email drafts. The Team screen now follows the web Team page: Now, Today’s load and Nobody on it. Team also has To give out, which picks waiting orders and shows who would get each before anything is saved, and Given out, which shows who was given what on a day. The phone's API list was regenerated from main's contract, with its broken Resend mail reference patched in the local copy only.

1. **Push notifications.** Late orders, approvals waiting, county sites going down and new sign-ins arrive on the lock screen, with a tap straight to the item. Needs Expo push tokens stored per session on the backend.
2. **Approve from the notification.** Leave, corrections and overtime get Approve and Decline buttons on the notification itself, so a manager answers in two seconds.
4. **Scan documents into an order.** Use the camera to photograph a deed or tax bill, crop it and attach it to the order, feeding the existing intake drafts.
5. **Offline punches and notes.** Clock in and add order notes with no signal; they send once the phone is back online, with a clear "waiting to send" mark.
6. **Chat on the order.** The order thread from `/api/chat/orders/{id}/thread` inside the order screen, so processors and QC talk without leaving it.
7. **Home screen widgets.** A small widget with today's punch and orders finished, and one for managers with who is in and how many orders are late.

Kept on the web on purpose: changing pay, approving payroll, bank files, report downloads and settings, where a bigger screen helps people check each line.
