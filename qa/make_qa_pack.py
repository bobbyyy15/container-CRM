"""Rebuilds the QA pack (test-case workbook + sample-data/) next to this script: python3 make_qa_pack.py  (needs openpyxl)."""
import csv, os, random
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule
from openpyxl.utils import get_column_letter

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, 'sample-data')
os.makedirs(DATA, exist_ok=True)
random.seed(413)

# ----------------------------------------------------------------------------------------
# Sample data. Every company starts with "QA " so test records are easy to find and clean
# up. Emails use reserved example domains (never delivered). Phones use the 555-01xx range
# reserved for fiction.
# ----------------------------------------------------------------------------------------
TEMPLATE = ['Date Added', 'PIC', 'Category', 'SMS Deliverability', 'Email Deliverability',
            'Industry', 'Service Locations', 'Country', 'State/Province', 'City',
            'Company Name', 'Contact Person', 'Direct Line', 'Phone 2',
            'Email Active', 'Email 2', 'Address']

PLACES = [  # (country, state, city, territory)
    ('USA', 'IL', 'Chicago', 'Illinois'), ('USA', 'OH', 'Columbus', 'Ohio'),
    ('USA', 'MI', 'Detroit', 'Michigan'), ('USA', 'WA', 'Seattle', 'Washington'),
    ('USA', 'OR', 'Portland', 'Oregon'), ('USA', 'CO', 'Denver', 'Colorado'),
    ('USA', 'MN', 'Minneapolis', 'Minnesota'), ('USA', 'NY', 'Buffalo', 'New York'),
    ('USA', 'PA', 'Pittsburgh', 'Pennsylvania'), ('USA', 'WI', 'Milwaukee', 'Wisconsin'),
    ('Canada', 'ON', 'Toronto', 'Ontario'), ('Canada', 'AB', 'Calgary', 'Alberta'),
    ('Canada', 'BC', 'Vancouver', 'British Columbia'), ('Canada', 'MB', 'Winnipeg', 'Manitoba'),
    ('Canada', 'QC', 'Montréal', 'Quebec'),
]
INDUSTRIES = ['Construction', 'Agriculture', 'Retail Storage', 'Logistics', 'Manufacturing',
              'Events', 'Mining', 'Self Storage', 'Farming', 'Oil & Gas']
WORDS = ['Northwind', 'Bluewater', 'Ironclad', 'Prairie', 'Summit', 'Harbor', 'Granite',
         'Cedar', 'Maple', 'Redline', 'Silverline', 'Frontier', 'Keystone', 'Lakeside',
         'Pioneer', 'Riverbend', 'Timberline', 'Westgate', 'Eastport', 'Highland', 'Crescent',
         'Falcon', 'Horizon', 'Juniper', 'Lighthouse']
SUFFIX = ['Freight Ltd', 'Builders Inc', 'Storage Co', 'Farms LLC', 'Logistics Corp',
          'Supply Inc', 'Contracting Ltd', 'Events Co', 'Holdings LLC', 'Industries Inc']
FIRST = ['Alex', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Jamie', 'Avery', 'Quinn',
         'Drew', 'Sam', 'Robin', 'Kerry', 'Dana', 'Lee', 'Pat', 'Reese', 'Skyler', 'Blake', 'Emery',
         'Hayden', 'Rowan', 'Sage', 'Parker', 'Logan']
LAST = ['Rivera', 'Chen', 'Okafor', 'Novak', 'Haddad', 'Lindqvist', 'Moreau', 'Tanaka', 'Silva',
        'Kowalski', 'Byrne', 'Patel', 'Duarte', 'Fischer', 'Nguyen', 'Adeyemi', 'Larsen', 'Costa',
        'Ivanova', 'Murphy', 'Santos', 'Weber', 'Kim', 'Ortiz', 'Brooks']


def phone(n):  # n in 0..99 -> (312) 555-01nn style, varied area codes
    area = [312, 614, 313, 206, 503, 303, 612, 716, 412, 414, 416, 403, 604, 204, 514][n % 15]
    return f'({area}) 555-01{n:02d}'


def clean_rows(count, start=0, prefix='QA'):
    rows = []
    for i in range(start, start + count):
        country, state, city, terr = PLACES[i % len(PLACES)]
        first, last = FIRST[i % len(FIRST)], LAST[(i * 7) % len(LAST)]
        company = f'{prefix} {WORDS[i % len(WORDS)]} {SUFFIX[(i * 3) % len(SUFFIX)]}'
        if i >= len(WORDS):
            company = f'{prefix} {WORDS[i % len(WORDS)]} {SUFFIX[(i * 3) % len(SUFFIX)]} {i}'
        slug = company.lower().replace(' ', '').replace('&', '')[:22]
        rows.append({
            'Date Added': f'2026-12-{(i % 9) + 1:02d}', 'PIC': '', 'Category': 'Proceed',
            'SMS Deliverability': '', 'Email Deliverability': '',
            'Industry': INDUSTRIES[i % len(INDUSTRIES)], 'Service Locations': terr,
            'Country': country, 'State/Province': state, 'City': city,
            'Company Name': company, 'Contact Person': f'{first} {last}',
            'Direct Line': phone(i % 100), 'Phone 2': '',
            'Email Active': f'{first.lower()}.{last.lower()}@{slug}.example.com',
            'Email 2': '', 'Address': f'{100 + i} Industrial Way, {city}',
        })
    return rows


def write_csv(name, header, rows):
    with open(os.path.join(DATA, name), 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.DictWriter(f, fieldnames=header) if isinstance(rows[0], dict) else csv.writer(f)
        if isinstance(rows[0], dict):
            w.writeheader(); w.writerows(rows)
        else:
            w.writerow(header); w.writerows(rows)


def write_xlsx(name, header, rows, sheet='Prospects'):
    wb = Workbook(); ws = wb.active; ws.title = sheet
    ws.append(header)
    for r in rows:
        ws.append([r.get(h, '') for h in header] if isinstance(r, dict) else r)
    for c in ws[1]:
        c.font = Font(bold=True)
    for i, h in enumerate(header, 1):
        ws.column_dimensions[get_column_letter(i)].width = max(14, len(h) + 4)
    wb.save(os.path.join(DATA, name))


def write_txt(name, lines):
    with open(os.path.join(DATA, name), 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')


CLEAN = clean_rows(25)
write_xlsx('01_prospects_clean.xlsx', TEMPLATE, CLEAN)
write_csv('01_prospects_clean.csv', TEMPLATE, CLEAN)

# 02 messy: other header names, odd formatting, and every skip/issue reason.
messy_header = ['Client Name', 'Contact Name', 'Mobile Number', 'Work Email', 'Category',
                'Province', 'City', 'Country']
m = clean_rows(8, start=40)
messy = [
    # valid rows, deliberately messy formatting
    [m[0]['Company Name'], m[0]['Contact Person'], '+1 614 555 0140', m[0]['Email Active'].upper(), 'Proceed', 'oh', 'columbus', 'usa'],
    [m[1]['Company Name'] + '   ', '  ' + m[1]['Contact Person'], '614.555.0141', m[1]['Email Active'], '', 'OH', 'Columbus', 'United States'],
    [m[2]['Company Name'], 'Zoë Lefèvre', '(514) 555-0142', 'zoe.lefevre@qa-quebec.example.org', 'Proceed', 'QC', 'Montréal', 'Canada'],
    ['QA Nameless Desk Ltd', '', '(416) 555-0143', '', 'Proceed', 'ON', 'Toronto', 'Canada'],
    ['QA ' + 'Extremely Long Company Name For Layout Testing Holdings International Group Limited', 'Lena Longfield', '(403) 555-0144', 'long.name@qa-long.example.com', 'Proceed', 'AB', 'Calgary', 'Canada'],
    # skipped: no company name
    ['', 'Olive Orphan', '(206) 555-0145', 'orphan@qa-orphan.example.com', 'Proceed', 'WA', 'Seattle', 'USA'],
    # skipped: no email and no phone
    ['QA Unreachable Co', 'Nora Silent', '', '', 'Proceed', 'OR', 'Portland', 'USA'],
    # issue: email without @
    ['QA Broken Inbox Supply Inc', 'Bea Broken', '(303) 555-0146', 'bad.email.qa-bad.example.com', 'Proceed', 'CO', 'Denver', 'USA'],
    # issue: duplicate email inside the same file (same as row 1, different case)
    ['QA Twin Inbox Holdings', 'Dana Twin', '(612) 555-0147', m[0]['Email Active'].lower(), 'Proceed', 'MN', 'Minneapolis', 'USA'],
    # issue: duplicate phone inside the same file, different formatting (same as row 3)
    ['QA Twin Dial Farms', 'Pat Twin', '514-555-0142', 'dup.phone@qa-dupphone.example.com', 'Proceed', 'QC', 'Laval', 'Canada'],
    # removed: marked Removed in the source sheet
    [m[3]['Company Name'], m[3]['Contact Person'], '(716) 555-0148', m[3]['Email Active'], 'Removed', 'NY', 'Buffalo', 'USA'],
    # blank row in the middle (should be ignored)
    ['', '', '', '', '', '', '', ''],
    [m[4]['Company Name'], m[4]['Contact Person'], '(412) 555-0149', m[4]['Email Active'], 'Proceed', 'PA', 'Pittsburgh', 'USA'],
]
write_csv('02_prospects_messy.csv', messy_header, messy)

# 02b: company names that look like column headers (known parser bug, 2026-12-11).
hdr = clean_rows(3, start=50)
hdr[1]['Company Name'] = 'Phone Depot Inc (QA)'
hdr[2]['Company Name'] = 'Mobile Storage Co (QA)'
HDR = ['Company Name', 'Contact Person', 'Direct Line', 'Email Active', 'City', 'State/Province', 'Country']
write_csv('02b_prospects_header_like_company_names.csv', HDR, [{k: r[k] for k in HDR} for r in hdr])

# 03 re-import overlap with 01.
overlap = [dict(r) for r in CLEAN[:5]]                     # already in your PIC -> duplicate
overlap += clean_rows(3, start=60)                          # new -> imported
conflict = dict(clean_rows(1, start=70)[0])                 # same email as CLEAN[6], other company
conflict['Email Active'] = CLEAN[6]['Email Active']
conflict['Company Name'] = 'QA Different Company Same Email Ltd'
overlap.append(conflict)
write_csv('03_prospects_reimport_overlap.csv', TEMPLATE, overlap)

# 04 headerless paste (tab separated): company, contact, email, phone, city, state.
paste = clean_rows(6, start=80)
write_txt('04_prospects_paste_headerless.tsv',
          ['\t'.join([r['Company Name'], r['Contact Person'], r['Email Active'], r['Direct Line'], r['City'], r['State/Province']]) for r in paste])

# 05 transposed: field names down column A, one prospect per column.
t = clean_rows(3, start=90)
fields = ['Company Name', 'Contact Person', 'Email Active', 'Direct Line', 'City', 'State/Province', 'Country']
with open(os.path.join(DATA, '05_prospects_transposed.csv'), 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f)
    for fld in fields:
        w.writerow([fld] + [r[fld] for r in t])

# 06 over the 5,000-row limit (the whole import must be refused).
big = clean_rows(5001, start=1000, prefix='QA Limit')
for i, r in enumerate(big):
    r['Direct Line'] = f'(555) {200 + i // 10000:03d}-{i % 10000:04d}'
    r['Email Active'] = f'limit{i}@qa-limit.example.com'
write_csv('06_prospects_over_limit_5001_rows.csv', TEMPLATE, big)

# 07 company-block cap: 101 companies to import, and the matching opt-out paste.
cap = clean_rows(101, start=200, prefix='QA Cap')
for i, r in enumerate(cap):
    r['Company Name'] = f'QA Cap Test Company {i + 1:03d}'
    r['Email Active'] = f'cap{i + 1:03d}@qa-cap.example.com'
    r['Direct Line'] = f'(555) 300-{i + 1:04d}'
write_csv('07a_prospects_101_companies_for_cap_test.csv', TEMPLATE, cap)
write_txt('07b_optouts_101_company_names.txt', [r['Company Name'] for r in cap])
write_txt('07c_optouts_100_company_names.txt', [r['Company Name'] for r in cap[:100]])

# 08 opt-out pastes.
write_txt('08a_optouts_exact_matches.txt', [
    CLEAN[10]['Email Active'],            # exact email
    CLEAN[11]['Direct Line'],             # exact phone, formatted
    '1' + ''.join(ch for ch in CLEAN[12]['Direct Line'] if ch.isdigit()),  # phone with leading 1
    CLEAN[13]['Company Name'],            # exact company name
    CLEAN[14]['Company Name'].upper(),    # company name, different case
    'not.in.crm@qa-unknown.example.net',  # no match -> still recorded as an opt-out
])
write_txt('08b_optouts_should_not_match.txt', [
    'QA',                                  # one word that appears in every QA company
    'Freight',                             # partial company name
    CLEAN[15]['Company Name'][:-4],        # company name cut short
    '5550115',                             # partial phone digits
    '%@%.example.com',                     # wildcard characters
    '_',                                   # single wildcard
])
write_txt('08c_optouts_company_block.txt', [CLEAN[16]['Email Active']])
write_txt('08d_optouts_over_1000_lines.txt', [f'overlimit{i}@qa-optout.example.net' for i in range(1001)])

# 09 deliverability pastes.
write_txt('09a_deliverability_bounced_emails.txt', [CLEAN[17]['Email Active'], CLEAN[18]['Email Active'], 'nobody@qa-unknown.example.net'])
write_txt('09b_deliverability_failed_numbers.txt', [CLEAN[19]['Direct Line'], CLEAN[20]['Direct Line'], '(555) 019-9999'])

# 10 stock import.
INV = ['Container Size', 'Condition', 'Depot', 'Vendor', 'City', 'State', 'Country', 'Quantity', 'Unit Cost', 'Sell Price']
inv = [
    ['20ft', 'Cargo Worthy', 'QA Chicago Yard', 'QA Vendor Alpha', 'Chicago', 'IL', 'USA', 12, 1850, 2650],
    ['40ft HC', 'One Trip', 'QA Chicago Yard', 'QA Vendor Alpha', 'Chicago', 'IL', 'USA', 6, 4200, 5400],
    ['20ft HC', 'WWT', 'QA Toronto Depot', 'QA Vendor Beta', 'Toronto', 'ON', 'Canada', 9, 2100, 2950],
    ['10ft', 'Brand New', 'QA Denver Yard', 'QA Vendor Gamma', 'Denver', 'CO', 'USA', 4, 2900, 3800],
    ['45ft HC', 'Used', 'QA Seattle Terminal', 'QA Vendor Beta', 'Seattle', 'WA', 'USA', 3, 3600, 4700],
    ['53ft HC', 'Refurbished', 'QA Calgary Yard', 'QA Vendor Delta', 'Calgary', 'AB', 'Canada', 2, 5200, 6900],
    ['40ft HC', 'As-Is', 'QA Columbus Yard', 'QA Vendor Gamma', 'Columbus', 'OH', 'USA', 0, 1500, 2100],
]
write_xlsx('10a_stock_import_valid.xlsx', INV, inv, sheet='Stock')
write_csv('10a_stock_import_valid.csv', INV, inv)
inv_bad = [
    ['', 'Cargo Worthy', 'QA Missing Size Yard', 'QA Vendor', 'Chicago', 'IL', 'USA', 5, 1800, 2500],
    ['20ft', '', 'QA Missing Condition Yard', 'QA Vendor', 'Chicago', 'IL', 'USA', 5, 1800, 2500],
    ['20ft', 'Used', '', 'QA Vendor', 'Chicago', 'IL', 'USA', 5, 1800, 2500],
    ['20ft', 'Used', 'QA Negative Qty Yard', 'QA Vendor', 'Chicago', 'IL', 'USA', -3, 1800, 2500],
    ['20ft', 'Used', 'QA Text Qty Yard', 'QA Vendor', 'Chicago', 'IL', 'USA', 'ten', 1800, 2500],
    ['20ft', 'Used', 'QA Valid Row Yard', 'QA Vendor', 'Chicago', 'IL', 'USA', 5, 1800, 2500],
]
write_csv('10b_stock_import_invalid.csv', INV, inv_bad)
write_txt('10c_stock_paste.tsv', ['\t'.join(str(v) for v in r) for r in inv[:3]])

# 11 manual entry data for the pipeline walk-through.
PIPE = ['Step', 'Field', 'Value']
pipe = [
    ['New prospect', 'Company', 'QA Pipeline Walkthrough Inc'],
    ['New prospect', 'Contact person', 'Morgan Pipeline'],
    ['New prospect', 'Email', 'morgan.pipeline@qa-pipeline.example.com'],
    ['New prospect', 'Phone', '(312) 555-0177'],
    ['New prospect', 'City / State / Country', 'Chicago / IL / USA'],
    ['Inquiry', 'Container', '40ft HC, One Trip, quantity 2'],
    ['Inquiry', 'Delivery', 'Chicago, IL'],
    ['Inquiry', 'Target price (USD)', '5,400 each'],
    ['Quotation', 'Unit price (USD)', '5,350'],
    ['Quotation', 'Delivery fee (USD)', '450'],
    ['Sale', 'Payment', 'Paid in full'],
    ['Second salesperson (SM2)', 'Company', 'QA Pipeline Walkthrough Inc (same company, different contact)'],
    ['Second salesperson (SM2)', 'Contact person', 'Jamie Secondrep'],
    ['Second salesperson (SM2)', 'Email', 'jamie.secondrep@qa-pipeline.example.com'],
    ['Second salesperson (SM2)', 'Phone', '(312) 555-0178'],
]
write_csv('11_manual_entry_values.csv', PIPE, pipe)

FILES = [
    ('01_prospects_clean.xlsx / .csv', 'Prospects > Import Excel', '25 valid prospects using the official template headers.', '25 imported, 0 duplicates, 0 conflicts.'),
    ('02_prospects_messy.csv', 'Prospects > Import Excel', 'Different header names, messy formatting, accents, a very long name, and one row for each problem type.', 'Preview: 7 ready, 2 skipped (no company; no email or phone), 3 issues (email without @; duplicate email; duplicate phone written differently). Blank row ignored. After import: 6 imported, 1 counted as removed (Category = Removed), and no extra prospect created for the bad-email or duplicate rows.'),
    ('02b_prospects_header_like_company_names.csv', 'Prospects > Import Excel', 'Company is the FIRST column (common in real sheets; the official template starts with Date Added, which avoids the bug). Three normal rows; two companies are named "Phone Depot Inc (QA)" and "Mobile Storage Co (QA)" (QA tag at the end on purpose: the bug only shows when the name starts with the word).', 'All 3 rows imported with the right company names. KNOWN BUG (found 2026-12-11): the parser misreads the file and offers 1 junk row. Expect this case to fail until fixed.'),
    ('03_prospects_reimport_overlap.csv', 'Prospects > Import Excel (after 01)', '5 rows already imported by file 01, 3 new rows, 1 row reusing an existing email under a different company.', '3 imported, 5 duplicates ("Already in this PIC"), 1 conflict (contact linked to a different company).'),
    ('04_prospects_paste_headerless.tsv', 'Prospects > Paste bulk', 'Six tab-separated rows with no header row. Open in a text editor, copy all, paste.', 'Columns detected (company, contact, email, phone, city, state); 6 imported.'),
    ('05_prospects_transposed.csv', 'Prospects > Import Excel', 'Field names run down column A; each prospect is a column.', '3 prospects detected and imported.'),
    ('06_prospects_over_limit_5001_rows.csv', 'Prospects > Import Excel', '5,001 rows: one over the limit.', 'Whole import refused with a clear message; nothing imported.'),
    ('07a_prospects_101_companies_for_cap_test.csv', 'Prospects > Import Excel', '101 test companies, one contact each, for the company-block cap test.', '101 imported.'),
    ('07b_optouts_101_company_names.txt', 'Opt-outs > Paste opt-outs, with "block company" ticked', 'The 101 company names from 07a.', 'Refused: more than 100 companies. Nothing changes.'),
    ('07c_optouts_100_company_names.txt', 'Opt-outs > Paste opt-outs, with "block company" ticked', 'The first 100 company names from 07a.', 'Accepted: all 100 blocked.'),
    ('08a_optouts_exact_matches.txt', 'Opt-outs > Paste opt-outs (block company NOT ticked)', 'Exact email, formatted phone, phone with leading 1, exact company name, company name in capitals, unknown email.', 'Each line matches its record (unknown email recorded with no match); matched prospects leave outreach.'),
    ('08b_optouts_should_not_match.txt', 'Opt-outs > Paste opt-outs', 'Partial words, partial phone digits, and wildcard characters.', 'Nothing in the CRM matches; no prospect is removed. Lines are recorded as plain opt-out values only.'),
    ('08c_optouts_company_block.txt', 'Opt-outs > Paste opt-outs, block company ticked', 'One contact email from file 01.', 'That contact\'s whole company is blocked.'),
    ('08d_optouts_over_1000_lines.txt', 'Opt-outs > Paste opt-outs', '1,001 lines.', 'Refused: at most 1,000 lines. Nothing changes.'),
    ('09a_deliverability_bounced_emails.txt', 'Deliverability > Email > paste', 'Two imported emails and one unknown.', 'Both imported contacts move to opt-outs per the email rules.'),
    ('09b_deliverability_failed_numbers.txt', 'Deliverability > Phone / SMS > paste', 'Two imported phones and one unknown.', 'Matched numbers handled per the phone rules.'),
    ('10a_stock_import_valid.xlsx / .csv', 'Stock > Import Excel', '7 stock rows using real catalog sizes and conditions.', '7 rows imported, including one with quantity 0.'),
    ('10b_stock_import_invalid.csv', 'Stock > Import Excel', 'Missing size / condition / depot, negative quantity, text quantity, and one valid row.', 'Clear message naming each bad row; nothing with a missing size/condition/depot or a negative quantity is saved; "ten" is flagged, not saved as blank. KNOWN (2026-12-11): today one bad row refuses the whole file with a technical message, and "ten" quietly becomes blank. Expect Fail until improved.'),
    ('10c_stock_paste.tsv', 'Stock > Paste bulk', 'Three tab-separated rows in the column order the dialog shows.', '3 rows imported.'),
    ('11_manual_entry_values.csv', 'Typed by hand (pipeline walkthrough)', 'Values to type for prospect, inquiry, quotation and sale, plus a second salesperson on the same company.', 'Use with test cases PIPE-* and OPT-*.'),
]

# ----------------------------------------------------------------------------------------
# Test cases: (area, screen, role, title, preconditions, steps, test data, expected, priority, type)
# ----------------------------------------------------------------------------------------
AD, SM, SM2, PR, OP, ANY = 'Admin', 'Sales manager', 'Sales manager 2', 'Procurement', 'Operations', 'Any role'
TC = []
def tc(area, screen, role, title, pre, steps, data, expected, pri='P2', kind='Functional'):
    TC.append((area, screen, role, title, pre, steps, data, expected, pri, kind))

# --- Sign-in and accounts
A = 'Sign-in & accounts'
tc(A, 'Login', ANY, 'Sign in with email and password', 'Active account.', '1. Open the site.\n2. Enter email and password.\n3. Click Sign in.', 'Your test account', 'Lands on the first screen for your role. Your name and avatar show in the top bar.', 'P1')
tc(A, 'Login', ANY, 'Sign in with username instead of email', 'Account has a username (set by an admin).', '1. Enter the username (not the email) and password.\n2. Sign in.', 'Username', 'Signs in the same as with email.', 'P1')
tc(A, 'Login', ANY, 'Wrong password', '', '1. Enter a valid email and a wrong password.\n2. Sign in.', '', 'Clear error message. Not signed in. The message does not reveal whether the email exists.', 'P1', 'Negative')
tc(A, 'Login', ANY, 'Unknown username', '', '1. Enter a username that does not exist and any password.', 'qa.no.such.user', 'Same generic error as a wrong password (no hint that the user is unknown).', 'P2', 'Security')
tc(A, 'Login', ANY, 'Sign in with Google', 'Google account email matches an invited CRM user.', '1. Click Continue with Google.\n2. Choose the account in the popup.', '', 'Popup closes and you are signed in to the CRM.', 'P1')
tc(A, 'Login', ANY, 'Google account that was never invited', 'A Google account that is NOT a CRM user.', '1. Continue with Google using that account.', '', 'Access is refused; no new account is created (sign-up is invite-only).', 'P1', 'Security')
tc(A, 'Login', ANY, 'Forgot password email', 'Use YOUR OWN real test inbox only.', '1. Click Forgot password.\n2. Enter your email.\n3. Open the email and follow the link.\n4. Set a new password and sign in with it.', 'Your own inbox', 'Reset email arrives; new password works; old one no longer works.', 'P2')
tc(A, 'Login', ANY, 'Weak password rejected on reset', 'On the set/reset password screen.', '1. Type a short or common password.', 'password1', 'Strength meter shows weak; the form will not accept it until it meets the rules.', 'P2', 'Negative')
tc(A, 'Login', ANY, 'Turned-off account', 'Admin has turned the account off.', '1. Sign in with the turned-off account.', '', '"Your account is turned off" screen with Check again and Sign out. No CRM data is visible.', 'P1', 'Security')
tc(A, 'Top bar', ANY, 'Sign out', 'Signed in.', '1. Open the account menu.\n2. Sign out.\n3. Press the browser Back button.', '', 'Returns to the login screen; Back does not show CRM data.', 'P1')
tc(A, 'Notifications', ANY, 'New sign-in prompts account setup', 'Account has never opened Account settings.', '1. Sign in.\n2. Open the bell.', '', 'A "finish setting up your account" notification is there; the bell shows a red dot.', 'P2')
tc(A, 'Notifications', ANY, 'Setup reminder clears after visiting Account settings', 'Setup notification is showing.', '1. Click the notification.\n2. Sign out and back in.', '', 'Opens Account settings and marks it read. No new setup reminder after signing in again.', 'P2')
tc(A, 'Account settings', ANY, 'Upload and crop a profile picture', '', '1. Account settings > upload a photo.\n2. Crop it and save.', 'Any JPG/PNG under 5 MB', 'New picture shows in Account settings and in the top bar.', 'P2')
tc(A, 'Account settings', ANY, 'Reject a non-image upload', '', '1. Try to upload a PDF or text file as the profile picture.', 'Any .pdf', 'Refused with a clear message; picture unchanged.', 'P3', 'Negative')
tc(A, 'Account settings', ANY, 'Remove profile picture', 'A picture is set.', '1. Click Remove.', '', 'Initials avatar is shown again everywhere.', 'P3')
tc(A, 'Account settings', ANY, 'Change full name and phone', '', '1. Edit full name and phone.\n2. Save.\n3. Reload the page.', 'Full legal name', 'Values are kept after reload; top bar shows the new name.', 'P2')
tc(A, 'Account settings', ANY, 'Change password', '', '1. Open the password section.\n2. Enter current and new password.\n3. Sign out and sign in with the new one.', '', 'New password works; old one does not.', 'P2')
tc(A, 'Account settings', ANY, 'Theme preference follows the account', '', '1. Choose Dark.\n2. Sign in from another browser.', '', 'The other browser opens in dark theme too.', 'P3')
tc(A, 'Account settings', ANY, 'Rapid preference changes are all saved', '', '1. Quickly click Amounts: US dollars, then Theme: Dark, then Amounts: Both.\n2. Reload.', '', 'All three choices are kept (last one wins for Amounts).', 'P3', 'Regression')

# --- Users & access (admin)
U = 'Users & access'
tc(U, 'Users', AD, 'Invite a user (link only)', 'Use a real address you control, or copy the link without sending.', '1. Users > Invite.\n2. Fill name, role and PIC.\n3. Copy the invite link.\n4. Open it in a private window and set a password.', 'Role: Sales manager', 'The new user can sign in and sees only Sales manager screens.', 'P1')
tc(U, 'Users', AD, 'Change a user\'s role', 'Test user exists.', '1. Change the role from Sales manager to Procurement.\n2. Test user reloads.', '', 'Test user\'s sidebar now shows Procurement screens only.', 'P1')
tc(U, 'Users', AD, 'Turn a user off and back on', 'Test user exists.', '1. Turn the user off.\n2. Test user tries to use the app.\n3. Turn them back on and click Check again.', '', 'Off: blocked screen. On again: access restored.', 'P1', 'Security')
tc(U, 'Users', AD, 'Set and change a username', '', '1. Set a username for a user.\n2. Try a username already taken (different capital letters).', 'qa.tester / QA.Tester', 'First saves. The duplicate is refused (usernames are case-insensitive).', 'P2')
tc(U, 'Users', AD, 'Give another user access to a PIC', 'SM1 and SM2 exist with their own PICs.', '1. Open PIC access for SM2\'s PIC.\n2. Give access to SM1.\n3. SM1 opens Prospects.', '', 'SM1 can now see SM2\'s records. Removing access hides them again.', 'P1', 'Security')
tc(U, 'Users', AD, 'Transfer a PIC\'s records', 'Test PIC with a few QA prospects.', '1. Transfer the PIC to another user.\n2. Check both users\' lists.', '', 'Records move to the receiving user; nothing is lost or duplicated.', 'P2')
tc(U, 'Users', SM, 'Sales manager cannot open Users', 'Signed in as Sales manager.', '1. Check the sidebar.\n2. Try typing the Users page into the address bar if possible.', '', 'No Users item; the page and its data are not reachable.', 'P1', 'Security')

# --- Prospects
P = 'Prospects'
tc(P, 'Prospects', SM, 'Create a prospect by hand', '', '1. Prospects > New prospect.\n2. Fill the fields from file 11.\n3. Save.', '11_manual_entry_values.csv (New prospect rows)', 'Prospect appears in the sheet under your PIC.', 'P1')
tc(P, 'Prospects', SM, 'Required fields on New prospect', '', '1. Open New prospect.\n2. Save with the company name empty.', '', 'Save is blocked with a clear message.', 'P2', 'Negative')
tc(P, 'Prospects', SM, 'Warn about an existing contact', 'File 01 imported.', '1. New prospect using an email from file 01.', 'Any email from 01', 'You are warned the contact already exists and can confirm or cancel.', 'P2')
tc(P, 'Prospects', SM, 'Edit a cell in the sheet', 'Prospects exist.', '1. Double-click a city cell.\n2. Type a new value, press Enter.\n3. Reload.', '', 'Value saved and kept after reload.', 'P1')
tc(P, 'Prospects', SM, 'Keyboard and multi-select in the sheet', '', '1. Click a cell and move with arrow keys.\n2. Shift-click to select several rows.', '', 'Selection follows the keys; bulk actions apply to the selected rows.', 'P3', 'UI')
tc(P, 'Prospects', SM, 'Search and filter prospects', 'File 01 imported.', '1. Search for a company name.\n2. Search for part of a phone number.\n3. Clear.', 'QA Harbor', 'Only matching rows show; clearing restores the list.', 'P2')
tc(P, 'Prospects', SM, 'Move a prospect to warm leads', '', '1. Select a QA prospect.\n2. Click To warm lead.', '', 'It leaves Prospects and appears in Warm leads.', 'P1')
tc(P, 'Prospects', SM, 'Remove a prospect with a reason', '', '1. Select a QA prospect > Remove.\n2. Pick a reason, leave "block company" unticked.', '', 'Prospect leaves the list and appears in Opt-outs as a contact.', 'P1')
tc(P, 'Prospects', SM, 'Remove requires a reason', '', '1. Remove, but leave the reason empty.', '', 'Cannot confirm without a reason.', 'P3', 'Negative')
tc(P, 'Prospects', SM, 'Sales manager sees only their own PIC', 'SM1 and SM2 each have QA prospects; no access grants.', '1. Sign in as SM1, then SM2, and compare lists.', '', 'Each sees only their own prospects. Admin sees both.', 'P1', 'Security')

# --- Import
I_ = 'Prospect import'
tc(I_, 'Prospects', SM, 'Download the template', '', '1. Import Excel > Template.', '', 'Excel file downloads with the 17 template columns.', 'P3')
tc(I_, 'Prospects', SM, 'Import a clean file', 'None of file 01 imported yet.', '1. Import Excel.\n2. Choose file 01.\n3. Preview rows, then import.', '01_prospects_clean.xlsx', 'Result: 25 imported, 0 duplicates, 0 conflicts. Rows appear under your PIC.', 'P1')
tc(I_, 'Prospects', SM, 'Import the CSV version', 'Run on a different PIC from the previous test, or skip.', '1. Import 01_prospects_clean.csv.', '01_prospects_clean.csv', 'Same result as the Excel file (accents like Montréal display correctly).', 'P3')
tc(I_, 'Prospects', SM, 'Messy file: header guessing and problem rows', '', '1. Import file 02.\n2. Read the preview notes before importing.\n3. Import.', '02_prospects_messy.csv', 'Headers like "Client Name" and "Work Email" are recognised. Preview: 7 ready, 2 skipped, 3 issues. After import: 6 imported and 1 removed (Category = Removed); no extra prospect for the bad-email or duplicate rows. Upper-case email saved in lower case; accents (Zoë, Montréal) display correctly.', 'P1')
tc(I_, 'Prospects', SM, 'Company names that look like column headers', '', '1. Import file 02b.\n2. Read the preview before importing.', '02b_prospects_header_like_company_names.csv', 'Preview shows 3 rows with the right company names ("Phone Depot Inc (QA)", "Mobile Storage Co (QA)"). KNOWN BUG: currently shows 1 junk row; do NOT import if the preview looks wrong. Mark Fail until fixed.', 'P1', 'Regression')
tc(I_, 'Prospects', SM, 'Re-import: duplicates and conflicts', 'File 01 already imported by YOU.', '1. Import file 03.', '03_prospects_reimport_overlap.csv', '3 imported, 5 duplicates ("Already in this PIC"), 1 conflict (contact linked to a different company). Nothing is duplicated in the sheet.', 'P1')
tc(I_, 'Prospects', SM, 'Paste rows without a header', '', '1. Import > Paste from sheet.\n2. Open file 04 in a text editor, copy everything, paste.\n3. Preview, then import.', '04_prospects_paste_headerless.tsv', 'Columns are detected; 6 imported.', 'P2')
tc(I_, 'Prospects', SM, 'Import a sideways (transposed) sheet', '', '1. Import file 05.', '05_prospects_transposed.csv', '3 prospects detected and imported.', 'P3')
tc(I_, 'Prospects', SM, 'Import over the 5,000-row limit', '', '1. Import file 06.', '06_prospects_over_limit_5001_rows.csv', 'Refused with a clear message. Nothing is imported.', 'P2', 'Negative')
tc(I_, 'Prospects', SM, 'Import a contact already on the opt-out list', 'An email from file 01 is on Opt-outs.', '1. Delete that prospect if needed, then re-import a file containing it.', '', 'Row is counted as removed ("on the removed/suppression list"), not imported.', 'P2')
tc(I_, 'Prospects', SM, 'Wrong file type', '', '1. Try to import a .pdf or .docx.', '', 'File is not accepted, or a clear message is shown. Nothing imported.', 'P3', 'Negative')
tc(I_, 'Prospects', SM, 'Import history shows only your own imports', 'SM1 and SM2 have both imported files with problem rows.', '1. As SM1, open import problems/history.\n2. Repeat as SM2.', '', 'Each sees only problem rows from their own imports. Admin sees all.', 'P1', 'Security')

# --- Warm leads, inquiries, validation
W = 'Warm leads & inquiries'
tc(W, 'Warm leads', SM, 'Create a warm lead by hand', '', '1. Warm leads > New warm lead.\n2. Fill and save.', '', 'Appears in Warm leads under your PIC.', 'P2')
tc(W, 'Inquiries', SM, 'Create an inquiry from a warm lead', 'A QA warm lead exists.', '1. Inquiries > New inquiry > From a warm lead.\n2. Pick the lead, fill container details from file 11.\n3. Submit.', '11_manual_entry_values.csv (Inquiry rows)', 'Inquiry is created with status Pending Validation. Procurement users get a notification.', 'P1')
tc(W, 'Inquiries', SM, 'Direct inquiry: existing client fills in from email', 'File 01 imported.', '1. New inquiry > Direct inquiry.\n2. Type an exact email from file 01.', 'Email from 01', 'Company and contact details fill in automatically.', 'P1')
tc(W, 'Inquiries', SM2, 'Client lookup hides another PIC\'s details', 'Client belongs to SM1. Signed in as SM2.', '1. Direct inquiry.\n2. Search by the company name or part of the phone.\n3. Search again by the exact email.', '', 'With a partial search, the email and phone are masked (***). With the exact email, only that email is shown in full; the phone stays masked.', 'P1', 'Security')
tc(W, 'Inquiries', SM, 'Inquiry with a missing required field', '', '1. New inquiry, leave container size empty, submit.', '', 'Blocked with a clear message.', 'P2', 'Negative')
tc(W, 'Validation queue', PR, 'Approve an inquiry', 'A QA inquiry is Pending Validation.', '1. Validation queue > open it.\n2. Approve.', '', 'Status changes; the salesperson gets an "approved" notification.', 'P1')
tc(W, 'Validation queue', PR, 'Reject an inquiry with a reason', 'A QA inquiry is pending.', '1. Reject with reason.\n2. Enter a reason and confirm.', 'Price below cost', 'Status becomes Validation Rejected; the salesperson is notified with the reason.', 'P1')
tc(W, 'Validation queue', PR, 'Reject requires a reason', '', '1. Reject with reason, leave it empty.', '', 'Cannot confirm without a reason.', 'P3', 'Negative')
tc(W, 'Validation queue', PR, 'Suggest an alternative container', 'Inquiry for a size not in stock.', '1. Offer an alternative.\n2. As the salesperson, open the inquiry and click Use alternative.', '', 'The inquiry switches to the alternative container.', 'P2')
tc(W, 'Inquiry board', ANY, 'Inquiry board counts match the list', 'Several QA inquiries in different states.', '1. Compare the board columns with the Inquiries list filters.', '', 'Counts and cards match.', 'P3')

# --- Quotations & sales
Q = 'Quotations & sales'
tc(Q, 'Inquiries', SM, 'Create a quotation from an approved inquiry', 'Your QA inquiry is approved.', '1. Inquiries > Quote.\n2. Enter prices from file 11.\n3. Save.', '11_manual_entry_values.csv (Quotation rows)', 'Quotation appears in Quotations as Draft; totals are correct.', 'P1')
tc(Q, 'Quotations', SM2, 'Cannot quote another PIC\'s inquiry', 'Inquiry belongs to SM1; SM2 has no access grant.', '1. As SM2, try to create a quotation for it.', '', 'Refused (not found / no permission). No quotation is created.', 'P1', 'Security')
tc(Q, 'Quotations', SM, 'Convert a quotation to a sale', 'A QA quotation exists.', '1. Quotations > Record sale.\n2. Fill payment and confirm.', '11_manual_entry_values.csv (Sale row)', 'Quotation becomes Converted; the sale appears in Sales; the customer appears in Active clients.', 'P1')
tc(Q, 'Quotations', SM, 'Remove a quotation', 'A QA quotation exists.', '1. Remove, give a reason, leave block company unticked.', '', 'Quotation becomes Rejected and leaves the open list.', 'P2')
tc(Q, 'Quotations', SM, 'A converted quotation cannot be removed', 'A converted QA quotation.', '1. Try to remove it.', '', 'Refused with a clear message.', 'P2', 'Negative')
tc(Q, 'Sales', SM, 'Record a sale manually', '', '1. Sales > Record manually.\n2. Fill and save.', 'Prices in USD', 'Sale appears in Sales and counts in dashboards.', 'P1')
tc(Q, 'Sales', SM, 'Sale amounts are numbers only', '', '1. Record manually; type letters or a negative price.', '-500 / abc', 'Refused with a clear message.', 'P2', 'Negative')
tc(Q, 'Active clients', SM, 'Open an active client', 'A QA sale exists.', '1. Active clients > View.', '', 'Shows the client with their sales history.', 'P3')

# --- Operations
O = 'Operations'
tc(O, 'Contracts', OP, 'Create a contract', 'A QA sale exists.', '1. Contracts > New contract.\n2. Link it to the QA sale and save.', '', 'Contract listed; View shows the right details.', 'P2')
tc(O, 'Pickups', OP, 'Schedule and update a pickup', 'A QA contract/sale exists.', '1. Pickups > set a date and status.\n2. Save.', '', 'Pickup saved and shown on the Overview pickups card.', 'P2')
tc(O, 'Customer accounts', AD, 'Filter customer accounts by PIC', 'Customers under at least two PICs.', '1. Customer accounts with no filter.\n2. Filter by one PIC.', '', 'Unfiltered shows all; filtered shows only that PIC\'s customers.', 'P2')
tc(O, 'Customer accounts', SM, 'Sales manager sees only their own customers', 'Signed in as Sales manager.', '1. Open Customer accounts.\n2. Try to switch the PIC filter (if shown).', '', 'Only your own customers, whatever filter is chosen.', 'P1', 'Security')
tc(O, 'Navigation', OP, 'Operations sees only operations screens', 'Signed in as Operations.', '1. Check the sidebar.', '', 'Stock, Container catalog, Contracts, Pickups, Customer accounts. No sales, reports or settings.', 'P1', 'Security')

# --- Stock
S = 'Stock & catalog'
tc(S, 'Stock', PR, 'Add a stock record', '', '1. Stock > Add stock.\n2. Size 20ft, condition Cargo Worthy, depot "QA Manual Yard", qty 3.\n3. Save.', '', 'Record listed with the right quantity and prices.', 'P1')
tc(S, 'Stock', PR, 'Size, condition and depot are required', '', '1. Add stock with depot empty.', '', '"Add a size, condition and depot to save."', 'P2', 'Negative')
tc(S, 'Stock', PR, 'Import stock from Excel', '', '1. Stock > Import Excel > file 10a.', '10a_stock_import_valid.xlsx', '7 rows imported, including the one with quantity 0.', 'P1')
tc(S, 'Stock', PR, 'Import stock with bad rows', '', '1. Import file 10b.', '10b_stock_import_invalid.csv', 'A clear message names each bad row; no row missing size/condition/depot or with a negative quantity is saved; a text quantity ("ten") is flagged. KNOWN: today the whole file is refused with a technical message and "ten" becomes blank. Mark Fail until improved.', 'P2', 'Negative')
tc(S, 'Stock', PR, 'Paste stock rows', '', '1. Stock > Paste bulk.\n2. Paste file 10c.', '10c_stock_paste.tsv', '3 rows imported.', 'P2')
tc(S, 'Stock', PR, 'Filter and search stock', 'Stock from 10a exists.', '1. Filter by condition One Trip.\n2. Search "QA Chicago".', '', 'Only matching rows.', 'P3')
tc(S, 'Container catalog', AD, 'Catalog lists drive the dropdowns', '', '1. Open Container catalog.\n2. Compare with the Add stock size/condition dropdowns.', '', 'Same sizes and conditions in both.', 'P3')

# --- Outreach, opt-outs, deliverability
X = 'Outreach & opt-outs'
tc(X, 'Outreach', SM, 'Compose an email from a template', 'Gmail connected (System settings); QA prospects exist.', '1. Outreach > Emails > pick QA contacts.\n2. Compose with a template.', 'Send ONLY to addresses you control', 'Placeholders are filled in; the email opens/sends from the connected account.', 'P2')
tc(X, 'Outreach', SM, 'Copy numbers for RingCentral', '', '1. Outreach > Numbers > select contacts.\n2. Copy for RingCentral, paste into a text editor.', '', 'Numbers paste in a clean, dialable format.', 'P3')
tc(X, 'Outreach', SM, 'Opted-out contacts are excluded from outreach', 'One QA contact is on Opt-outs.', '1. Look for that contact in Outreach.', '', 'Not offered for email or calls.', 'P1')
tc(X, 'Opt-outs', SM, 'Paste exact matches', 'File 01 imported.', '1. Opt-outs > Paste opt-outs.\n2. Paste file 08a, block company unticked.', '08a_optouts_exact_matches.txt', 'All 6 lines recorded. The 5 matching contacts/companies leave outreach. The unknown email is recorded with no match.', 'P1')
tc(X, 'Opt-outs', SM, 'Partial words and wildcards do not match anything', 'File 01 imported.', '1. Paste file 08b.\n2. Check Prospects.', '08b_optouts_should_not_match.txt', 'No QA prospect is removed. Lines are recorded as plain values only.', 'P1', 'Security')
tc(X, 'Opt-outs', SM, 'Block a whole company from one contact', 'File 01 imported.', '1. Paste file 08c with "Also block everyone at the same company" ticked.', '08c_optouts_company_block.txt', 'Every contact at that company appears on Opt-outs as a company block; its prospects and warm leads leave outreach.', 'P1')
tc(X, 'Opt-outs', SM, 'Company block refuses more than 100 companies', 'File 07a imported.', '1. Paste file 07b with block company ticked.\n2. Then paste 07c.', '07b / 07c', '07b refused ("more than 100 companies"), nothing changes. 07c accepted: 100 companies blocked.', 'P2')
tc(X, 'Opt-outs', SM, 'More than 1,000 lines refused', '', '1. Paste file 08d.', '08d_optouts_over_1000_lines.txt', '"Paste at most 1,000 lines at a time." Nothing changes.', 'P2', 'Negative')
tc(X, 'Opt-outs', SM, 'Restore an opt-out', 'A QA opt-out exists.', '1. Opt-outs > Restore on that row.', '', 'Row leaves Opt-outs; the record can be contacted again.', 'P2')
tc(X, 'Opt-outs', SM2, 'Opt-out keeps other salespeople\'s open deals', 'SM1 and SM2 each have a contact at "QA Pipeline Walkthrough Inc". SM2 has an open quotation there.', '1. As SM1, remove SM1\'s prospect at that company with "Block entire company" ticked.\n2. As SM2, check the bell, Inquiries and Quotations.', '11_manual_entry_values.csv (SM2 rows)', 'SM2 gets "QA Pipeline Walkthrough Inc opted out" naming SM1 and the reason. SM2\'s quotation is still open. SM2\'s prospects at that company left outreach. SM1 gets no notification.', 'P1', 'Regression')
tc(X, 'Opt-outs', SM2, 'Opt-out notification is not repeated while unread', 'Previous test done; SM2 has NOT read the notice.', '1. Block the same company again (another contact).\n2. Check SM2\'s bell.', '', 'Still one unread notice for that company, not two.', 'P3')
tc(X, 'Opt-outs', SM2, 'Opt-out notification opens Inquiries', 'SM2 has the notice.', '1. Click it.', '', 'Opens Inquiries and marks the notice read.', 'P3')
tc(X, 'Deliverability', SM, 'Paste bounced emails', 'File 01 imported.', '1. Deliverability > Email > paste file 09a.', '09a_deliverability_bounced_emails.txt', 'The two matched contacts are handled per the email rules shown on the page.', 'P2')
tc(X, 'Deliverability', SM, 'Paste failed numbers', 'File 01 imported.', '1. Deliverability > Phone / SMS > paste file 09b.', '09b_deliverability_failed_numbers.txt', 'Matched numbers handled per the phone rules shown on the page.', 'P2')
tc(X, 'Daily log', SM, 'Log daily activity', '', '1. Daily log > enter today\'s calls/emails.\n2. Open Previous entries.', '', 'Today\'s entry saved and listed; Outreach progress reflects it.', 'P2')

# --- Dashboards & reports
R = 'Dashboards & reports'
tc(R, 'Overview', SM, 'Overview figures match the data', 'Known QA sales exist.', '1. Open Overview.\n2. Compare totals with the Sales list for the same period.', '', 'Figures match.', 'P1')
tc(R, 'Overview', AD, 'Export Overview to PDF', '', '1. Overview > Export PDF.', '', 'PDF downloads, readable, amounts in USD.', 'P2')
tc(R, 'Outreach progress', SM, 'Outreach progress and PDF', '', '1. Open Outreach progress.\n2. Export PDF.', '', 'Charts load; PDF downloads.', 'P3')
tc(R, 'PIC performance', AD, 'PIC performance compares PICs', '', '1. Open PIC performance.', '', 'Each PIC listed with their figures.', 'P3')
tc(R, 'Best clients', SM, 'Best clients ranking', '', '1. Open Best clients.', '', 'Ranked by value; QA test sale appears where expected.', 'P3')
tc(R, 'Profit', AD, 'Profit report and rate note', '', '1. Open Profit.', '', 'Figures load; a note shows the exchange rate and its date when pesos are shown.', 'P3')
tc(R, 'Inquiry funnel', SM, 'Inquiry funnel stages', '', '1. Open Inquiry funnel.', '', 'Counts per stage match the Inquiries list.', 'P3')
tc(R, 'Monthly report', AD, 'Monthly report for a chosen month', '', '1. Monthly report > pick this month.\n2. Export.', '', 'Report for the whole organisation; export downloads.', 'P2')
tc(R, 'Monthly report', SM, 'Monthly report is limited to your own PIC', 'Signed in as Sales manager.', '1. Open Monthly report.', '', 'Only your own figures.', 'P1', 'Security')
tc(R, 'Monthly report', SM, 'User with no PIC sees an empty report', 'A non-admin account not linked to a PIC.', '1. Open Monthly report.', '', 'Empty report, never the whole organisation\'s figures.', 'P2', 'Security')

# --- Currency
C = 'Currency display'
tc(C, 'Account settings', ANY, 'Show amounts in pesos', '', '1. Account settings > Amounts: Pesos.\n2. Open Sales, Overview, Quotations.', '', 'Amounts show in ₱ using the current daily rate; the rate and date are shown in Account settings.', 'P2')
tc(C, 'Account settings', ANY, 'Show both currencies', '', '1. Amounts: Both.\n2. Open Sales and Overview on desktop and phone width.', '', 'USD with the peso amount beside or under it; nothing overlaps or wraps badly.', 'P2', 'UI')
tc(C, 'Exports', ANY, 'Exports stay in US dollars', 'Amounts set to Pesos.', '1. Export any report.', '', 'Export uses USD only.', 'P2')
tc(C, 'Forms', SM, 'Price inputs are in USD with a peso hint', 'Amounts set to Both.', '1. Open New quotation and type a price.', '5000', 'Field is labelled (USD); a peso hint updates as you type.', 'P3')

# --- Settings (admin)
T = 'System settings'
tc(T, 'System settings', AD, 'Connect Gmail', 'Gmail not connected (or disconnect first).', '1. System settings > Connect Gmail.\n2. Approve in Google.', '', 'Returns to the CRM signed in, shows "connected". The address bar does not keep any code.', 'P1')
tc(T, 'System settings', AD, 'Cancel Gmail connection', '', '1. Start Connect Gmail.\n2. Cancel on Google\'s screen.', '', 'Returns with a "cancelled" message; nothing connected.', 'P3')
tc(T, 'System settings', AD, 'Disconnect Gmail', 'Gmail connected.', '1. Disconnect.', '', 'Shows not connected; sending from Outreach asks to connect.', 'P3')
tc(T, 'System settings', AD, 'Add and edit an email template', '', '1. Add template with placeholders.\n2. Save, edit, Discard a change.', 'Hello {first_name}', 'Saved template available in Outreach; Discard throws away unsaved edits.', 'P2')
tc(T, 'System settings', AD, 'Turn a notification type off', '', '1. Notifications: turn "Ticket approved" off.\n2. Approve a QA inquiry.', '', 'The salesperson gets no approval notification. Turn it back on afterwards.', 'P3')
tc(T, 'Territories', AD, 'Add and remove a territory', '', '1. Territories > add "QA Test Territory".\n2. Remove it.', '', 'Added and removed cleanly.', 'P3')
tc(T, 'Daily targets', AD, 'Set daily targets', '', '1. Daily targets > change calls and profit target.\n2. Save.', '', 'Saved; Outreach progress uses the new targets.', 'P3')
tc(T, 'Navigation', SM, 'Settings hidden from non-admins', 'Signed in as Sales manager.', '1. Check the sidebar.', '', 'No Territories, Daily targets, System settings or Users.', 'P1', 'Security')

# --- General UI
G = 'General UI'
tc(G, 'Top bar', ANY, 'Global search', 'QA data exists.', '1. Press Ctrl+K (Cmd+K on Mac).\n2. Type a QA company name.', 'QA Harbor', 'Search box gets focus; matching records listed; clicking one opens it.', 'P2')
tc(G, 'Top bar', ANY, 'Notification dot and list', 'You have an unread notification.', '1. Look at the bell.\n2. Open it and click the notification.', '', 'Red dot visible; clicking marks it read and the dot disappears when none are left.', 'P2')
tc(G, 'Top bar', ANY, 'Dark mode toggle', '', '1. Toggle dark mode on several screens.', '', 'All text readable; no white flashes or unreadable tables.', 'P3', 'UI')
tc(G, 'Layout', ANY, 'Phone-size screen', '', '1. Open the site on a phone (or narrow the browser to ~390px).\n2. Open the menu and visit 5 screens.', '', 'Menu opens and closes; tables scroll sideways; nothing cut off.', 'P2', 'UI')
tc(G, 'Layout', ANY, 'Very long names', 'File 02 imported (long company name).', '1. Find the long-name company in Prospects and in search.', '', 'Text is shortened or wraps neatly; layout does not break.', 'P3', 'UI')
tc(G, 'Live updates', SM, 'Changes appear without reloading', 'Two browsers signed in as the same user.', '1. Edit a QA prospect in browser A.\n2. Watch browser B.', '', 'Change appears in B within a few seconds.', 'P3')
tc(G, 'Errors', ANY, 'Backend down shows a clear error', 'Only on a local/dev setup.', '1. Stop the backend.\n2. Try to load a screen.', '', 'Friendly error message, no blank page.', 'P3', 'Negative')
tc(G, 'Browsers', ANY, 'Works in Chrome, Edge, Safari, Firefox', '', '1. Sign in and run the P1 smoke cases in each browser.', '', 'Same behaviour in each.', 'P2', 'UI')

# ----------------------------------------------------------------------------------------
# Workbook
# ----------------------------------------------------------------------------------------
PREFIX = {A: 'AUTH', U: 'USER', P: 'PROS', I_: 'IMP', W: 'INQ', Q: 'QUO', O: 'OPS', S: 'STK', X: 'OPT', R: 'RPT', C: 'CUR', T: 'SET', G: 'UI'}
wb = Workbook()
thin = Side(style='thin', color='D0D5DD')
border = Border(left=thin, right=thin, top=thin, bottom=thin)
head_fill = PatternFill('solid', fgColor='1F2937')
head_font = Font(bold=True, color='FFFFFF')
wrap = Alignment(wrap_text=True, vertical='top')

# Sheet 1: how to use
ws = wb.active; ws.title = 'Read me'
readme = [
    ('Container CRM: QA test cases', ''),
    ('', ''),
    ('How to use', '1. Set up the test accounts on the "Accounts" sheet.\n2. Import the sample files listed on the "Sample data" sheet when a test case asks for them (they are in the sample-data folder next to this workbook).\n3. Run the cases on "Test cases". Set Status, your name and the date. For failures, write what happened and attach a screenshot.\n4. Run all P1 cases first (smoke test), then P2, then P3.'),
    ('Status values', 'Not run · Pass · Fail · Blocked (cannot run because something else is broken) · N/A'),
    ('Priority', 'P1 = must work before release · P2 = important · P3 = nice to have'),
    ('Type', 'Functional · Negative (wrong input should be refused) · Security (people must not see or change what isn\'t theirs) · UI · Regression (recently fixed; check it stays fixed)'),
    ('Test data rules', '• Every sample company starts with "QA" so it is easy to find and delete afterwards.\n• Sample emails use example.com / example.org / example.net, which never receive mail. Never type real customers\' details.\n• Phone numbers use the 555-01xx range reserved for fiction.\n• The CRM uses ONE shared live database. Anything you import or create is real data: use only the QA files, and tell the admin when you finish so QA records can be cleaned up.\n• Only send emails (invites, password resets, outreach) to inboxes you own.'),
    ('Reporting a bug', 'Write: the case ID, what you did, what you expected, what happened, browser and device, and a screenshot.'),
]
for r in readme:
    ws.append(r)
ws['A1'].font = Font(bold=True, size=14)
for row in ws.iter_rows(min_row=3):
    row[0].font = Font(bold=True); row[0].alignment = wrap; row[1].alignment = wrap
ws.column_dimensions['A'].width = 18; ws.column_dimensions['B'].width = 110

# Sheet 2: accounts
ws = wb.create_sheet('Accounts')
acc = [('Account', 'Role', 'Linked to a PIC?', 'Used for'),
       ('Admin', 'Admin', 'Yes', 'Users, settings, organisation-wide reports, PIC access.'),
       ('SM1', 'Sales manager', 'Yes (own PIC)', 'Most sales cases.'),
       ('SM2', 'Sales manager', 'Yes (a different PIC)', 'Cases that check one salesperson cannot see or change another\'s records, and opt-out notifications.'),
       ('Procurement', 'Procurement', 'Optional', 'Validation queue, stock.'),
       ('Operations', 'Operations', 'Optional', 'Contracts, pickups, customer accounts.'),
       ('No-PIC user', 'Sales manager', 'No', 'Monthly report edge case only.'),
       ('', '', '', ''),
       ('Notes', 'Ask the admin to create these with Users > Invite and copy the invite links. Do not share passwords in this file.', '', '')]
for r in acc:
    ws.append(r)
for c in ws[1]:
    c.fill = head_fill; c.font = head_font
for row in ws.iter_rows():
    for c in row:
        c.alignment = wrap
for col, wdt in zip('ABCD', (16, 18, 22, 80)):
    ws.column_dimensions[col].width = wdt

# Sheet 3: test cases
ws = wb.create_sheet('Test cases')
headers = ['ID', 'Area', 'Screen', 'Role', 'Priority', 'Type', 'Title', 'Preconditions', 'Steps', 'Test data', 'Expected result', 'Status', 'Tested by', 'Date', 'Actual result / notes']
ws.append(headers)
counters = {}
for (area, screen, role, title, pre, steps, data, expected, pri, kind) in TC:
    counters[area] = counters.get(area, 0) + 1
    ws.append([f'{PREFIX[area]}-{counters[area]:02d}', area, screen, role, pri, kind, title, pre, steps, data, expected, 'Not run', '', '', ''])
widths = [10, 20, 18, 16, 9, 12, 34, 30, 46, 28, 46, 11, 14, 12, 36]
for i, wdt in enumerate(widths, 1):
    ws.column_dimensions[get_column_letter(i)].width = wdt
for c in ws[1]:
    c.fill = head_fill; c.font = head_font; c.alignment = Alignment(vertical='center', wrap_text=True)
for row in ws.iter_rows(min_row=2):
    for c in row:
        c.alignment = wrap; c.border = border
ws.freeze_panes = 'C2'
ws.auto_filter.ref = f'A1:{get_column_letter(len(headers))}{ws.max_row}'
n = ws.max_row
dv = DataValidation(type='list', formula1='"Not run,Pass,Fail,Blocked,N/A"', allow_blank=True)
ws.add_data_validation(dv); dv.add(f'L2:L{n}')
for val, color in (('Pass', 'D1FADF'), ('Fail', 'FEE4E2'), ('Blocked', 'FEF0C7'), ('N/A', 'EAECF0')):
    ws.conditional_formatting.add(f'L2:L{n}', CellIsRule(operator='equal', formula=[f'"{val}"'], fill=PatternFill('solid', fgColor=color)))
for c in ws['E'][1:]:
    if c.value == 'P1':
        c.font = Font(bold=True, color='B42318')

# Sheet 4: sample data
ws = wb.create_sheet('Sample data')
ws.append(['File (in sample-data folder)', 'Where to use it', 'What is in it', 'Expected result'])
for r in FILES:
    ws.append(r)
for c in ws[1]:
    c.fill = head_fill; c.font = head_font
for row in ws.iter_rows(min_row=2):
    for c in row:
        c.alignment = wrap; c.border = border
for col, wdt in zip('ABCD', (40, 36, 60, 60)):
    ws.column_dimensions[col].width = wdt

# Sheet 5: summary
ws = wb.create_sheet('Summary')
ws.append(['Area', 'Cases', 'Pass', 'Fail', 'Blocked', 'Not run'])
areas = list(dict.fromkeys(t[0] for t in TC))
for i, a in enumerate(areas, 2):
    ws.append([a,
               f'=COUNTIF(\'Test cases\'!B:B,A{i})',
               f'=COUNTIFS(\'Test cases\'!B:B,A{i},\'Test cases\'!L:L,"Pass")',
               f'=COUNTIFS(\'Test cases\'!B:B,A{i},\'Test cases\'!L:L,"Fail")',
               f'=COUNTIFS(\'Test cases\'!B:B,A{i},\'Test cases\'!L:L,"Blocked")',
               f'=COUNTIFS(\'Test cases\'!B:B,A{i},\'Test cases\'!L:L,"Not run")'])
last = len(areas) + 1
ws.append(['Total'] + [f'=SUM({col}2:{col}{last})' for col in 'BCDEF'])
for c in ws[1]:
    c.fill = head_fill; c.font = head_font
for c in ws[last + 1]:
    c.font = Font(bold=True)
ws.column_dimensions['A'].width = 26

wb.move_sheet('Summary', offset=-3)
wb.save(os.path.join(ROOT, 'Container-CRM-QA-Test-Cases.xlsx'))
print('cases', len(TC), 'by priority', {p: sum(1 for t in TC if t[8] == p) for p in ('P1', 'P2', 'P3')})
print('files', sorted(os.listdir(DATA)))
