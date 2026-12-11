# QA pack

- `Container-CRM-QA-Test-Cases.xlsx`: 123 test cases (P1 smoke tests first), with sheets for test accounts, sample data, and a pass/fail summary.
- `sample-data/`: files to import or paste when a test case asks for them. Every company starts with "QA" (or ends with "(QA)"), emails use example.com/.org/.net, and phones use the 555-01xx range, so nothing reaches a real person and test records are easy to clean up.
- `make_qa_pack.py`: rebuilds both. Edit the cases there, then run `python3 make_qa_pack.py` (needs `openpyxl`).

The app uses one shared live database: anything imported during QA is real data. Tell the admin when testing ends so QA records can be removed.
