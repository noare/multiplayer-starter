# Customer data map: what a clinic brings when it starts on Larkspur

**Read it as a model:** [open the customer data model](/data-model). Same content, laid out by category, with filters for customer type and day 1. This page is the source; the view is drawn from it on every load.

**Status:** v0.2 (Nov 26) - 9 line items in 3 categories. Category 1 is verified against two onboardings. The others are an initial mapping.

**What this is:** the one list of everything a clinic brings, or could bring, when it starts on Larkspur. For each line item: what it is, which kinds of customer it applies to, where it lives today, where it lands in Larkspur, whether it has to be there on day 1, and how we get it.

**What it derives** (each is a filter on the table, nothing is kept twice):

1. **The day-1 set** - rows marked Must. If one is missing, the clinic does not go live.
2. **The customer's homework** - rows the clinic has to act on: a connection to authorize, a template to fill, a call to attend.
3. **The special-handling list** - rows where a plain load is not enough.

**Not this doc:** the week-by-week onboarding plan, which lives in each customer's folder.

**References:** [Corner Street overview](/doc/customers/corner-street-dental-group/overview.md) · [Bayview overview](/doc/customers/bayview-dental/overview.md)

---

## 1. How to read the table

One row is one line item: the smallest thing we would ask a clinic for, or decide not to ask for.

| Field | What it answers |
| --- | --- |
| Line item | The thing itself in plain words, then one sentence that pins it down |
| Applies to | The customer types that bring it: Single clinics, Clinic groups, or All |
| System of record | Where it lives at the clinic today |
| Held in Larkspur | Where it lands in the product |
| Day 1 | Must (in place before go-live) or Recommended (brought in when the clinic reaches for it) |
| At onboarding | How we get it during onboarding |
| End state | Where it should come from once the clinic is settled |
| Special handling | What needs care |
| Refresh | How often it changes |

## 2. How we bring it in

| Method | Who acts | How it works | The onboarding ask | How it stays fresh |
| --- | --- | --- | --- | --- |
| Integration sync | Clinic authorizes, we connect | A read connection to the practice system | Fifteen minutes with whoever holds the admin login | Nightly |
| Template import | Clinic fills a sheet | A spreadsheet in our format, loaded once | Send the template a week before kickoff | By hand, on request |
| Set up together | Both, on a call | Entered in the product during a session | One forty-five minute session | Edited in the product |

## 3. The categories

| # | Category | Applies to | Line items | Asked for first by |
| --- | --- | --- | --- | --- |
| 1 | Patients and contact details | All | 4 | Jonas Becker |
| 2 | Appointments and schedule | All | 3 | Jonas Becker |
| 3 | Locations and staff | Clinic groups | 2 | Marco Silva |

## 4. What changes by customer type

- **Single clinics** - one practice system, one front desk, so nearly everything arrives through one sync.
- **Clinic groups** - often two practice systems after an acquisition, and patients seen at more than one location. Matching the same patient across systems is the hard part.

## 5. The master table

### 1 · Patients and contact details - verified

| Line item | Applies to | System of record | Held in Larkspur | Day 1 | At onboarding | End state | Special handling | Refresh |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Patient list - every active patient with a name and a date of birth | All | Practice system | Patients | Must | **Integration sync** - nightly read of active patients | Integration sync | None | Nightly |
| Mobile numbers - the number a reminder is sent to | All | Practice system | Patients | Must | **Integration sync** - comes with the patient list | Integration sync | About one in five numbers is a landline. We check before the first text | Nightly |
| Contact preference - text, email, or call only | All | The front desk's memory | Patients | Recommended | **Set up together** - the front desk marks the patients they know | Edited in the product | Never guessed. Blank means the clinic's default | When the front desk changes it |
| Carer contacts - the person who manages a patient's appointments | Single clinics, Clinic groups | Paper notes | Not brought in | Recommended | **Template import** - only if the clinic asks | Not brought in | Personal data about a third person. Needs the clinic's written go-ahead | Rarely |

### 2 · Appointments and schedule - initial mapping, verify with Jonas Becker on the next onboarding

| Line item | Applies to | System of record | Held in Larkspur | Day 1 | At onboarding | End state | Special handling | Refresh |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Future appointments - everything booked from go-live day onward | All | Practice system | Calendar | Must | **Integration sync** - read once, then nightly | Integration sync | None | Nightly |
| Appointment types - the list of visit kinds and how long each takes | All | Practice system | Settings | Must | **Set up together** - mapped to our types on the kickoff call | Edited in the product | Clinics name the same visit differently. Never merged without asking | Rarely |
| Waitlist - patients who want an earlier slot | All | A paper list at the front desk | Waitlist | Recommended | **Template import** - typed up by the front desk | Edited in the product | None | Daily |

### 3 · Locations and staff - initial mapping, verify with Marco Silva and Corner Street

| Line item | Applies to | System of record | Held in Larkspur | Day 1 | At onboarding | End state | Special handling | Refresh |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Clinic locations - each site with its address and opening hours | Clinic groups | Operations lead's spreadsheet | Settings | Must | **Template import** - one row per clinic | Edited in the product | None | Rarely |
| Shared patients - patients seen at more than one clinic | Clinic groups | Two practice systems | Patients | Recommended | **Integration sync** - matched on name and date of birth | Integration sync | Matches below full confidence are shown to the front desk, never merged silently | Nightly |

## 6. Open questions

1. Do groups want one contact preference per patient, or one per clinic?
2. Who at a group can authorize the second practice system?
