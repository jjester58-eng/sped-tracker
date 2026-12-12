# Tenant bootstrap (per environment)

The shared migration chain no longer creates any real district, campus,
entitlement or platform-administrator identity. Environments that already
applied the original migrations keep their existing rows; nothing is deleted.

New environments (staging, a second customer, a rebuilt project) are
provisioned per environment by an operator, using the service role or the SQL
editor, and never by committing identities to the repository.

## 1. Create the district and campuses

```sql
insert into public.districts (name, slug)
values ('<District name>', '<district-slug>')
returning id;

insert into public.schools (district_id, name, school_code, school_type, timezone, is_active)
values ('<district id>', '<Campus name>', '<CODE>', '<school_type>', 'America/Chicago', true);
```

## 2. Enable licensed modules

```sql
insert into public.district_module_entitlements (district_id, module_key, is_enabled, entitlement_source)
values ('<district id>', 'student_management', true, 'subscription');
-- repeat for each licensed module key
```

## 3. Platform administrators

Platform administrators must sign in once (so an `auth.users` row exists with a
confirmed email) and are then allowlisted and pinned to that account:

```sql
insert into public.platform_admin_allowlist (email, active, user_id)
select lower(u.email), true, u.id
from auth.users u
where lower(u.email) = lower('<admin email>')
  and u.email_confirmed_at is not null;
```

An entry without `user_id` still works for a confirmed, non-SSO account with
that email, but pinning is recommended.

## 4. First district administrator

A platform administrator either inserts the first `district_admin`
membership directly, or creates a `district_invitations` row for the person's
email; the person accepts with `select public.accept_district_invitation('<id>')`
after signing in with a confirmed email. All later staff join by invitation.
