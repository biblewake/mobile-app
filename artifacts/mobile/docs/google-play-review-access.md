# Google Play reviewer access

Bible Wake uses RevenueCat as the subscription authority for normal users. A
designated Google Play reviewer can be granted temporary, account-scoped access
without making a purchase.

## Enable the reviewer account

1. Have the reviewer account sign in once so its row exists in `public.users`.
2. Find that account's UUID in Supabase.
3. As a trusted administrator, insert or update its grant:

   ```sql
   insert into public.review_access_grants (user_id, enabled, platform)
   values ('REVIEWER_USER_UUID', true, 'android')
   on conflict (user_id)
   do update set enabled = excluded.enabled, platform = excluded.platform;
   ```

Do not expose administrator credentials in the app. Authenticated app users can
read only their own grant and cannot create or modify grants.

## Disable access after review

As a trusted administrator:

```sql
update public.review_access_grants
set enabled = false
where user_id = 'REVIEWER_USER_UUID';
```

The app refreshes the grant when it returns to the foreground. With the grant
disabled, an unsubscribed reviewer account follows the normal RevenueCat
paywall path.

## Play Console App access instructions

Replace the placeholders below with the designated test account details:

> Sign in using the provided Google test account. This account has reviewer
> access enabled and can use the complete Android app without purchasing a
> subscription. Complete the normal onboarding questions and setup. After
> sign-in, the app skips all subscription paywall pages and opens the Home
> screen. Do not enter billing information and do not attempt a purchase.

Include in Play Console:

- Test account username: `[ADD IN PLAY CONSOLE]`
- Test account password: `[ADD IN PLAY CONSOLE]`
- Any required Google account recovery or sign-in notes

Never commit the reviewer password or other credentials to this repository.