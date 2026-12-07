# ElevatEd Shared AI Core

Status: foundational server-side service only. No assistant route is enabled by this change.

## What this adds

`lib/ai/core.ts` provides shared primitives for future assistant routes:

- Supabase access-token verification with `auth.getUser(token)`.
- A caller-scoped Supabase client using the publishable key and caller bearer token. It does not use the service-role key.
- A global emergency switch (`AI_GLOBAL_ENABLED`) that defaults to disabled.
- An explicit model allowlist (`AI_ALLOWED_MODELS`); models not listed are rejected.
- An injected district/school/assistant access resolver. If it throws or denies, the request fails closed.
- Optional rate-limit and audit callbacks so storage and policy can be implemented against reviewed district schema.
- Centralized Gateway request, timeout, input/output limits, and safe provider errors.
- Audit metadata deliberately excludes prompts, student records, and generated content.

## Required environment variables

```env
AI_GLOBAL_ENABLED=false
AI_GATEWAY_API_KEY=
AI_ALLOWED_MODELS=
```

The model allowlist must contain exact approved Gateway model identifiers, separated by commas. Do not enable the global switch until the district-specific policy resolver, usage controls, and provider privacy review are in place.

## Security boundary

The core does **not** invent or query an AI-approval table. The current schema has district/school memberships and module entitlements, but no reviewed district AI-consent, provider-approval, or AI-budget model. Each route must provide a resolver that checks all of the following using the caller-scoped Supabase client:

1. Active district membership and, where relevant, active campus membership.
2. The required role and module entitlement for that assistant.
3. A district-level approval for that exact assistant and approved provider/model.
4. Any required school/campus restrictions.

A missing resolver, failed database call, mismatched district, or denial must block the request. Do not substitute a service-role client or accept district/role claims from the browser as proof of authorization.

The audit callback should persist only metadata (actor, district, campus, assistant, model, outcome, duration, and character counts). Do not store prompts, model responses, or student records in ordinary application logs. The callback itself must be implemented with a reviewed persistence policy before production use.

## Deliberate limitations

- No API route calls this service yet.
- No AI assistant is turned on.
- No database migration or table was added.
- No student data is sent to a model by this foundation.
- No automatic schedule, IEP, placement, eligibility, or course-request decisions are permitted.
- Rate limiting is an injected fail-closed integration point; it is not yet backed by a durable store.
- District AI approvals and budgets remain a schema/design task.

## Next implementation sequence

1. Design and review district-scoped AI approvals, provider/model allowlists, and budget/rate-limit persistence.
2. Implement route-specific authorization resolvers using the reconciled membership and module-entitlement model.
3. Add unit tests for disabled-by-default behavior, malformed tokens, cross-district denial, resolver errors, model allowlists, size limits, and provider failures.
4. Port the Schedule Assistant first using synthetic/non-student data.
5. Keep Inclusion Progress and Student Course Planning disabled until their independent data-access and privacy gates pass.
6. Verify provider retention, training, subprocessors, and contractual terms for the exact model/account before any student information is transmitted.
