# Mobile app: what to build next

Every item in More now opens a real screen. These are the features I'd add next, most useful first.

1. **Push notifications.** Late orders, approvals waiting, county sites going down and new sign-ins arrive on the lock screen, with a tap straight to the item. Needs Expo push tokens stored per session on the backend.
2. **Approve from the notification.** Leave, corrections and overtime get Approve and Decline buttons on the notification itself, so a manager answers in two seconds.
3. **Search everything.** One search box on Home across orders, people, clients and counties, backed by `/api/search`.
4. **Scan documents into an order.** Use the camera to photograph a deed or tax bill, crop it and attach it to the order, feeding the existing intake drafts.
5. **Offline punches and notes.** Clock in and add order notes with no signal; they send once the phone is back online, with a clear "waiting to send" mark.
6. **Chat on the order.** The order thread from `/api/chat/orders/{id}/thread` inside the order screen, so processors and QC talk without leaving it.
7. **Home screen widgets.** A small widget with today's punch and orders finished, and one for managers with who is in and how many orders are late.
8. **Petty cash with a photo receipt.** Add a cash entry from the phone and attach the receipt photo, which clears the "without a receipt" count.
9. **Face ID or fingerprint lock.** Reopen the app with biometrics instead of signing in again.

Kept on the web on purpose: changing pay, approving payroll, bank files, report downloads and settings, where a bigger screen helps people check each line.
