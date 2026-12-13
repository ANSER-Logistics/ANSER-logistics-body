This file is created as an answer for Issue [#71](https://github.com/ANSER-Logistics/ANSER-logistics-body/issues/71) in `ANSER-logistics-body` repo.
(2nd Update: Written by @SiPhung953 on 12th Dec 2026.)


---
### ANSER-Logistic's future, a proposal by @SiPhung953

#### Provided options
- **A:** One install per customer. Each business gets its own database, app and n8n. The cost is operations: every new customer means another full setup, so the work grows with each customer.
- **B:** One install, many companies. Add a company column to the tables and filter by it in every query. This is a big task, and it's risky: one forgotten filter shows one customer's data to another. It needs a migration.

#### Decision
Option A is the better option right now, here are some reasons:
   1. From the beginning, ANSER-Logistic was built as a proprietary, custom app for Hoang Phat only.
   2. The development team have discussed creating a "ANSER-base", the purpose is to create a set of reusable component for other custom ANSER app tailored for the business needs, the discussion haven't got an answer. If "ANSER-base" happens each new business gets its own custom app built from shared components, which is option A by design.

#### Status
Status: decided on 12/12/2026 by the project owner. Option A, and ANSER stays proprietary.

#### When to revisit
Revisit this decision when any of these happens:
   - @PCBoiz decides to sell ANSER to SMEs or ANSER is no longer proprietary by definition.
   - A second business signs up.
   - Setting up one customer takes more than 12 hours.