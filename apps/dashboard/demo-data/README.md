# Demo tenant (test deployment only)

The `google` tenant for the Vercel test deploy: its published design systems (`ds/`) and Studio records (`studio/`),
copied from a local Studio. The app reads them when `DS_STORE_ROOT=demo-data/ds` is set (the Studio stays off).
`/demo.html` shows the chat widget. Visitors can sign in only when `DEMO_TENANT_SECRET` is set
(`node apps/dashboard/scripts/demo-secret.mjs`); anyone who opens the page is then the same demo user.
Do not use this for real customers.
