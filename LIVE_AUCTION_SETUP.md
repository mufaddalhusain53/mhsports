# Live auction setup

## Supabase

Run these migrations in order in the Supabase SQL Editor:

1. `supabase/migrations/202610190002_live_auctions.sql`
2. `supabase/migrations/202610190003_auction_background.sql`
3. `supabase/migrations/202610190004_auction_console_projector.sql`
4. `supabase/migrations/202610190005_auction_result_display.sql`
5. Apply the remaining auction rule migrations in timestamp order, including `202610190006_bid_increment_rules.sql`, `202610200001_auction_team_reserve.sql`, `202611040001_auction_team_rtm.sql`, `202611040002_auction_rtm_reauction.sql`, `202611180001_auction_categories.sql`, `202611180002_auction_mode_reset.sql`, `202611180003_auction_scheduled_date.sql`, and `202611180004_auction_performance.sql`.
6. Apply `supabase/migrations/202611270001_auction_rtm_visibility.sql` before deploying the RTM visibility setting.
7. Apply `supabase/migrations/202611270002_auction_category_realtime.sql` to enable live updates of category opening prices.
8. Apply `supabase/migrations/202611270003_projector_player_fields.sql` before deploying projector profile field settings.
9. Apply `supabase/migrations/202611270004_projector_theme.sql` before deploying projector theme settings.
10. Apply `supabase/migrations/202611280001_viewer_squad_view.sql` before deploying viewer squad view settings, and `supabase/migrations/202611280002_player_category_visibility.sql` before deploying category visibility settings.
11. Apply `supabase/migrations/202612020002_auction_player_contacts.sql` before deploying player imports with private WhatsApp contacts and consent.
12. Apply `supabase/migrations/202612060001_auction_player_hold.sql` before deploying player holds.

Together, they create the auction tables, category-specific opening prices and per-team minimum/maximum player limits, read-only public policies, atomic bid/sale functions, the public image bucket, Realtime publication entries, tournament background and presentation-logo settings, live-console operations for skipping and re-auctioning players, persistent current-player sold/unsold results, and an index for per-bid team roster validation. Existing player categories are backfilled with the tournament's current base price and maximum squad size.

The app uses the existing Supabase URL and server-side `SUPABASE_SECRET_KEY` configuration. Keep the secret key server-only; public clients can read only the auction tables and public images.

On Vercel, the tournament admin and public auction API functions are configured in `vercel.json` to run in Tokyo (`hnd1`), close to the linked Supabase database in `ap-northeast-1`. If the database moves, update those function regions and redeploy. Verify the deployed `x-vercel-id` and bid latency after deployment.

## WhatsApp sale messages

Set only the server-only `WHATSAPP_ACCESS_TOKEN` environment variable locally and in Vercel; never use `NEXT_PUBLIC_` or commit tokens. Restart the local server or redeploy after changing it. Select the live or test sender's **Phone Number ID**, and enter the **template name** and approved template language per tournament in Overview > WhatsApp notifications. A different previously saved sender ID remains selectable for that tournament. Choose English (`en`) or English (US) (`en_US`) to match Meta exactly. Existing and new tournaments default to English (US). Use a template on that sender with a text header containing `tournament_name` and a body containing the named parameters `tournament_name`, `player_name`, `team_name`, `auction_value`, and `auction_link` in that order. There is no manual connection test.

Apply `supabase/migrations/202612020001_whatsapp_sale_test.sql`, `202612020002_auction_player_contacts.sql`, `202612020003_whatsapp_test_contact_status.sql`, `202612020004_auction_whatsapp_setting.sql`, `202612020005_auction_whatsapp_sender_settings.sql`, `202612070001_auction_whatsapp_template_data.sql` and `202612100001_auction_whatsapp_template_language.sql` to the intended database before deploying this version. In each tournament's Overview, select the Phone Number ID, fill in the template name, select the template language, choose **WhatsApp Notification Enable?** Yes or No, and save. Enabling requires both fields. New tournaments default to No. Using a test sender, only verified recipients added in API Setup receive messages; a real sender can incur charges.

When enabled, a committed sold result in Live mode for that tournament schedules the template to the sold player's privately imported WhatsApp number, only when their recorded consent is Yes. **While enabled, any consenting player's imported number may receive the message**, so only enable it with a verified list. Unsold and Trial Mode results do not send. Re-sales send again. RTM changes do not send a correction. Setting No prevents new messages from being scheduled; queued messages recheck the setting before sending, but an in-progress request cannot be recalled. The player lists show each player's latest result (with a Refresh WhatsApp status button and a status filter in the Run view). Accepted means Meta accepted the request, not that it was delivered. Rejected means Meta rejected the request. For new rejections, check the server or Vercel function logs for `WhatsApp sale message rejected by Meta`, the HTTP status, and Meta error code and subcode. When Meta reports a recognized parameter-count mismatch, `parameterMismatch` shows the component and sent/expected counts. The response message, token, and recipient number are not logged. No consent or no number means nothing was sent; contact error means the private contact lookup failed; settings error means the Phone Number ID or template name is missing or invalid. Pending, sending and uncertain records need review. There are no automatic retries or delivery webhooks.

Delivery-status tracking and RTM correction notifications are not yet integrated.

## Admin workflow

1. Sign in at `/admin` and open **Live Auctions → Auction Hosting**.
2. Create a tournament. The generated slug is the public URL, for example `/auction/quadclash-season-2`.
3. Use the **Overview** tab's collapsed **Tournament settings**, **Auction Look & Feel**, and **WhatsApp notifications** sections to manage the auction date, RTM visibility, viewer squad view, projector theme, player detail fields, and notification settings. Category visibility defaults to on and can be changed alongside the other player detail fields. When enabled, assigned categories are displayed even if there is only one; blank and “None” categories are hidden. Theme 1 is the existing layout; Theme 2 is a spotlight layout. Turning RTM off hides its counts and result labels on viewer pages and the RTM action in the auction console; it does not change auction rules or team RTM counts. Before the auction starts, the viewer page displays “Auction scheduled for [date]”. Configure each team's starting points, player base price, bid increment, and squad-size limits in **Categories & Rules**.
4. Add at least two teams and import player data whose Category values match the configured category names before starting the auction.
5. Optionally add sponsors and upload team/sponsor logos.
6. Use **Branding** to optionally set a background and configure the projector's tournament logo and organizer-logo rotation.
7. Download the Excel player template, fill it in, and upload it from **Players** before starting. Individual player details can also be edited from the same tab.
8. Before starting, edit a team's name/logo or delete it from the **Teams** tab; team details are locked after the auction starts.
9. Open the separate **Run auction** page from the tournament setup page. Choose **Trial Mode** for practice (resets do not require a password) or **Live** for the real auction (mode changes and resets require the configured `ADMIN_PIN`). Start the auction there, select a next player randomly or in sequence, optionally filter by category, or call a player directly by number. The player table can call any player or re-auction a sold/unsold player. Enter the bid amount and click a team button to make it the highest bidder, then use **Sold**, **Unsold**, or **Skip**.

Use **Hold player** in the player pool to exclude an available player from automatic and manual selection. Viewers and the projector still show the player as available. The player currently on the block cannot be held; select another player first. Use **Release hold** to return the player to the queue under the applied category filter. Holds remain in place through auction resets and player re-imports until released.

Category rules remain editable after the auction starts. Changes apply to subsequent bids; a category maximum cannot be lowered below a team's already-sold count, and a base price cannot be raised above the current bid for its active player. Categories with assigned players cannot be deleted. Player imports are locked after the auction starts. Bids use the current player's category base price, category maximums are enforced per team, and available budgets reserve funds for category and tournament squad minimums. The console, viewer and projector show the same category-aware maximum bid, including the RTM allowance, or indicate when the current category is full. An auction cannot start if there are not enough players to satisfy configured category minimums, or be completed until each team satisfies those minimums. Use Reset auction to return all players to available, restore team starting points and used RTMs, clear the current player/bid, and return the tournament to setup while preserving its configuration. Mode changes require the admin PIN. Public pages are view-only.

## Player workbook

In **Auction Setup → Players**, download the Excel template and upload the completed workbook while the auction is in setup.

Import `.xlsx` or `.xls` with one player per row in the first worksheet. `Name` (or `First Name` and `Last Name`) is required. `Category` (also accepted as `Grade`) is required and must match a category configured for the tournament; if absent, `Role` is used as the category. Player number can be omitted; the row number is used. Optional recognized columns include `Role`, `Batting Style`, `Bowling Style`, `Last Season Team`, and `Photo URL` (also accepted as `PlayerLink`). `Previous Team` is also accepted for existing import files. Google Drive photo links must be accessible to viewers; shared file-view links are displayed as images.

The optional `WhatsappNumber` column must be text in international format, including `+` and the country code. An authenticated admin can also view or change the number in the player editor, including after the auction starts; changing it does not change consent. `PlayerConsent` accepts Yes or No (also true/false or 1/0); a blank means consent is not recorded. Record Yes only for actual permission to receive Beyond Auctions sale notifications. These two fields are stored separately in a service-role-only table, not in public player records, APIs, or Realtime. Other registration columns, such as ITS ID, are not imported.

Player number is the matching key within a tournament. Uploading a number that already exists updates that player's details, including category, from the workbook; new numbers are added. On re-import, a blank `WhatsappNumber` or `PlayerConsent` cell clears that saved value; if a column is entirely absent, its existing values are preserved. Uploads are available only while the tournament is in setup.

## Public pages

- `/auction` lists auctions that have started.
- `/auction/privacy` and `/auction/datadeletion` contain the Beyond Auctions privacy policy and manual deletion-request instructions. The `privacy` and `datadeletion` tournament slugs are reserved.
- `/auction/{tournament-slug}` shows the live overview.
- `/auction/{tournament-slug}/summary` shows team budgets and points.
- `/auction/{tournament-slug}/players` filters the player list by status and category.
- `/auction/{tournament-slug}/{team-slug}` shows an individual team's budget and purchased players.
- `/auction/{tournament-slug}/projector` is the fullscreen projector display with Live, Teams, and Players tabs. All teams appear in one grid; the grid scrolls if needed on smaller screens. Select a team to view all its squad cards in a scrollable grid. The projector has no site header or footer; the Players list uses the same player cards as the viewer, can be searched and filtered by status or category, and scrolls within the fixed viewport.
- `/auction/{tournament-slug}/overlay` is a transparent live-stream overlay styled with a player-details card, centered shield portrait, and team/player-count/points table. Add this URL as an OBS Browser Source (1920 × 1080) and place it above the video source; the graphic is anchored near the bottom and updates live.

Public and projector pages use the background configured in admin and subscribe to Supabase Realtime for immediate auction and team updates. Teams without uploaded logos display an initials-based team mark. The projector rotates organizer logos on the left and sponsor logos on the right, with the tournament logo and name in the center. Its team summary and the overlay's team panel scroll slowly when there are more than four teams; with reduced motion enabled, they can be scrolled manually. The overlay shows the leading team's logo alongside the current bid.

Before the first bid, the console, viewer, projector, and stream overlay display the player's category base price, or the tournament base price if no category is available. Once a bid is placed, they display the actual bid.

Share `/auction/{tournament-slug}` with viewers. They do not need to sign in. The viewer displays tournament sponsors in a moving strip above the navigation; the Sponsor tab shows their full details. Viewers can use the page navigation to open the team summary, full player list, or an individual team page. The admin chooses cards or field view for team squads; both sort players by sold points, highest first, and field positions are illustrative. The player list uses three columns on larger screens, and its filters include the matching and total counts. Scrollbars are hidden throughout the site, but scrolling remains enabled. The public `/auction` page lists tournaments after they have started.

On `beyondauctions.vercel.app`, the homepage opens the auction list, and `/admin/auctions` and its subpages host auction administration. Requests to those admin pages on `mhsports53.vercel.app` redirect to Beyond Auctions; other admin pages and non-auction pages redirect to MH Sports. API routes and assets remain available on both domains. Localhost stays local for testing. A super admin signed in on MH Sports is automatically signed in to Beyond Auctions when opening auction administration from MH Sports. Both deployments must use the same `ADMIN_SESSION_SECRET`, admin PIN and session settings. The transferred session expires no later than the original session. Sessions remain host-specific: logging out on one domain does not log out the other. The admin panel links to the viewer, projector, and overlay on the auction domain except on localhost; copy buttons always copy shareable Beyond Auctions URLs.
