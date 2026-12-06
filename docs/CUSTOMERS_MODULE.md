# Customers Module — Current State

Rewritten 2026-12-06. The earlier version of this file was the pre-build plan from 2026-08-27,
when Customer Accounts was mock data and Contracts and Pickups did not exist. All of that has
since been built; this file now describes what is there. Use `git log -- docs/CUSTOMERS_MODULE.md`
for the original reasoning.

## 1. What a customer is

A customer is not entered by hand. A **customer account** opens with a company's first won sale.
Later sales are added to it. One company can hold **several accounts**, each with its own
contact and Client ID (migration 072, `customer_accounts`).

- **Active:** the account's most recent **Won** sale is within the last 3 months.
- **Floating:** it has Won sales, but the most recent is older than 3 months.
- A company with no Won sale is not a customer. It may still be a Prospect, Warm Lead or Inquiry.
- **Cancelled** sales stay visible in Sales Tracker but count toward no customer total.

`customer_accounts_view` computes the per-account figures from Won sales: sales count, units,
revenue, gross profit, last purchase, and Active/Floating. The account's **PIC** is the first one
that applies:

1. the account's owner;
2. the company's account owner;
3. the PIC on the account's first Won sale.

## 2. How it connects

```
Quotation → convert to sale ─┐
Manual sale / sales import ───┼─► sales (Won) ─► customer account ─┬─► Active clients, Customer accounts
                              │                                     ├─► Best clients, dashboard "Active clients"
                              │                                     ├─► Contracts → Pickups
                              │                                     └─► Masterpay (payment dates)
```

- **First transaction** decides whether a sale opens a new account or joins an existing one. It
  needs a phone and an email. A repurchase is found with the fast lookup (`GET /customers/lookup`).
- **Dashboard "Active clients"** counts Active rows in the same view, so the dashboard and the
  Active clients screen always agree.
- **Masterpay** is the only place a payment date is kept. Sales Tracker reads payment status
  from it.

## 3. Screens and access

| Screen | Who | Shows |
|---|---|---|
| Active clients | admin, sales_manager | A sales manager sees their own PIC's accounts; an admin sees every account. Repeat inquiry / sale from a row. |
| Customer accounts | admin, sales_manager, operations | Every account, company-wide (master list). |
| Contracts | admin, sales_manager (the API also lets operations read and update them, for pickups) | Contracts raised against Won sales; they allocate stock. |
| Pickups | admin, operations, sales_manager | Collection tracking for contracts. |
| Masterpay | admin, operations | Payment status and dates per sale. |

API: `backend/src/routes/customer.routes.ts`, `contract.routes.ts` and `masterpay.routes.ts`.
Every route is role-gated. Deleting a customer account deletes its Won sales, so only admin and
sales_manager may do it.

## 4. Roles

There are four roles: **admin**, **sales_manager**, **procurement** (inquiry validation) and
**operations** (stock, pickups, Masterpay). The old `manager` / `pic` / "inventory_inquiry" names
in the earlier plan were replaced in migration 021. Sales data is scoped by PIC: a sales manager
acts only on their own PIC's records, and the API checks this in code (`services/ownership.ts`).
See `docs/OPERATIONS_MODULE.md` for the operations role.
