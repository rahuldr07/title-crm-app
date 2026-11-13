# Rule port: tiers and golden files

`ARCHITECTURE.md` section 13 defines the three tiers. This file places every function exported
from `web/src/domain` (as of `d941705^`) in one of them, and names the golden file or the reason
it has none.

- **Port**: pure already; golden files must match exactly.
- **Port with explicit inputs**: the logic is kept, every hidden input (store, seed, clock)
  becomes an argument, and the defects listed in section 13 are fixed on purpose. A case that
  differs carries `python` and `why` in its golden file.
- **Redesign**: written to a specification in the task named, with its own tests and no parity.
  Browser stores, hooks, setters and providers are redesign: their job moves to a server
  endpoint, a capability check or a database row.

Regenerate the goldens with `scripts/goldens.sh` (it needs node; pytest does not); the assignment
goldens come from the current `web/`, the rest from `d941705^`. The generated
files are committed under `tests/golden/<module>/<function>.json`, and
`tests/golden/test_golden.py` parametrises over them through `tests/golden/adapters.py`.

## Checked by golden files

| Domain function | Tier | Python | Golden file |
| --- | --- | --- | --- |
| `slaRuleFor` | port with explicit inputs | `sla.rules.promise_for` | `sla/promise_hours` |
| `dueFor` (tier hours) | port with explicit inputs | `orders.rules.tier_hours` | `sla/tier_hours` |
| `stageWindows` | port with explicit inputs | `sla.rules.stage_windows` | `sla/stage_windows` |
| `sharesFor` | port with explicit inputs | `sla.rules.shares_for` | `sla/shares_for` |
| `feeFor` (price of a tier) | port with explicit inputs | `clients.rules.price_for` | `clients/price_for` |
| product fee plus tier, per client and product | port with explicit inputs | `clients.queries.quote` rules | `clients/quote` |
| `structureOf` | port with explicit inputs | `payroll.rules.pay.structure_of` | `payroll/structure` |
| PF inside `payslipOf` | port with explicit inputs | `payroll.rules.statutory.provident_fund` | `payroll/provident_fund` |
| ESI inside `payslipOf` | port with explicit inputs | `payroll.rules.statutory.employee_state_insurance` | `payroll/esi` |
| PT inside `payslipOf` | port with explicit inputs | `payroll.rules.statutory.professional_tax` | `payroll/professional_tax` |
| `taxUnder` | port with explicit inputs | `payroll.rules.tax` | `payroll/tds` |
| `payslipOf` (gross, deductions, net) | port with explicit inputs | `payroll.rules.pay.compute` | `payroll/payslip` |
| `otPay`, `otMinsFor` | port with explicit inputs | `payroll.rules.pay.overtime_for` | `payroll/payslip` |
| `settlement` (gratuity) | port with explicit inputs | `payroll.rules.settlement.gratuity` | `payroll/settlement` |
| `words` | port | `payroll.rules.words.in_words` | `payroll/amount_in_words` |
| `fyOfMonth`, `fyOfPayMonth`, `fyOf` | port | `payroll.rules.tax.financial_year` | `payroll/fiscal_year` |
| `leaveBalance` | port with explicit inputs | `leave.rules.balance_for` | `leave/balance` |
| `worked` | port with explicit inputs | `attendance.rules.pair` | `attendance/worked_minutes` |
| `lateBy` | port with explicit inputs | `attendance.rules.late_minutes` | `attendance/late_minutes` |
| `placeOf` | port | `attendance.rules.place` | `attendance/place` |
| `metres` | port | `attendance.rules.metres_between` | `attendance/distance` |
| `restCheck` | port with explicit inputs | none yet (BE-25 deferred the break rule) | `attendance/rest_check` (pending) |
| `ratingComplete`, `ratingAverage`, defect line | port with explicit inputs | `orders.rules.check_scores`, `overall`, `is_defect` | `quality/rating` |
| `qcAverage`, `ratedPeople` totals | port | `orders.rules.summarize` | `quality/summary` |
| `orderState` | port with explicit inputs | `orders.rules.standing` | `orders/state` |
| `staleness`, `needsFollowUp` | port | `leads.rules.staleness`, `needs_follow_up` | `leads/staleness` |
| `statusOf`, `balance` | port with explicit inputs | `invoices.rules.standing`, `outstanding` | `invoices/status` |
| `sumBy`, `outstandingOf` | port with explicit inputs | `invoices.rules.total_of`, `outstanding` | `invoices/totals` |
| `monthBounds` | port | none yet (invoice list ranges, BE-33) | `invoices/month_bounds` (pending) |
| `idProblem` (PAN, UAN, Aadhaar) | port | `staff.rules.normal_pay` | `staff/pay_identifiers` |
| `bankProblem` | port | `staff.rules.normal_pay`, `normal_ifsc` | `staff/bank_details` |
| `isEmail` | port | `staff.rules.normal_email` | `staff/email` |
| `narrowPool` | redesign (BE-17) checked as a floor | `assignment.rules.choose` | `assignment/narrow_pool` |
| `wouldSelfReview` | port with explicit inputs | `assignment.rules.self_review_with` | `assignment/self_review` |

`assignment/narrow_pool` is not a parity target: the engine is redesigned, but its pick and its
stop cause agree with the prototype on all 1,080 stage placements of the five-day seed, so the
file stays as a regression floor. The one behaviour that differs by design is in
`assignment/self_review`.

## Deliberate divergences

Every case that differs carries its section 13 defect in its `why`. The classes found:

| Defect | Where |
| --- | --- |
| `Math.round` on floats, and rounding twice | `clients/price_for`, `payroll/structure`, `payroll/payslip` |
| halves round towards +infinity | `payroll/amount_in_words` |
| same-day arithmetic (overnight shift) | `attendance/worked_minutes` |
| leave year and carry-forward cap | `leave/balance` |
| tier floor (P5) | `sla/tier_hours` |
| default promise leaked across products | `sla/promise_hours` |
| flat professional tax, ESI test on reduced pay, ESI rounding | `payroll/professional_tax`, `payroll/esi`, `payroll/payslip` |
| no marginal relief, flat TDS | `payroll/tds`, `payroll/payslip` |
| overtime at 1x | `payroll/payslip` |
| gratuity years | `payroll/settlement` |
| self-review in one direction only | `assignment/self_review` |
| a cancelled order is not done and counts as late | `orders/state` |

## Not checked by golden files

| Domain functions | Tier | Reason or home |
| --- | --- | --- |
| `makeDay`, `computeBoard`, `board`, `runDay`, `previewAssign`, `arrivalById`, `staffRows`, `deptRows`, `arrivalAsOrder`, `dayLoadOf`, `dayLoadsOf`, `useDayLoad`, `useDayLoads`, `loadOf`, `teamLoad`, `liveWork`, `useLiveWork`, `resetBoard`, `pipelineLoad`, `pipelineToday`, `placementOf`, `receivedOn`, `receivedDays` | redesign | assignment engine and order pipeline (BE-15, BE-17); the seed day is synthetic |
| `LEVEL_EDITOR`, `setCov`, `setCounty`, `addCounty`, `setPersonLevel`, `addLevel`, `removeLevel`, `useLevels`, `resetLevels`, `currentLevels`, `personLevelOf`, `currentCoverage` | redesign | levels and coverage tables (BE-17) |
| `coversProduct`, `makeCoverage`, `covWord`, `levelMoves` | port | `assignment.rules.covers_product`; the narrow-pool golden exercises it. Place coverage (`coversPlace`, `stateName`, `EVERYSTATE`) was removed on both sides |
| `ruleMatches`, `freeOn`, `defaultContext`, `EXCLUSION` | redesign | custom rules and availability (BE-17) |
| `RULE_KIND`, `ruleWhen`, `ruleThen`, `ruleEffectParts`, `ruleEffect`, `canRemove`, `covOK`, `ruleProblem` | port | rule text; rewritten with the rules editor (BE-17) |
| `currentRules`, `useRuleBook`, `insertAt`, `toggleRule`, `saveRule`, `removeRule`, `setEngine`, `resetRules`, `useRules`, `RulesProvider` | redesign | rules tables (BE-17) |
| `isDefaultRule`, `defaultRule`, `slaText`, `slaHours`, `TIERS`, `tierOf`, `shareTotal`, `budgetOK`, `checkpoints`, `STAGE_STATUS`, `curIdx`, `curStageOf`, `orderPlan`, `orderAtRisk`, `dueOf`, `hh` | port with explicit inputs | SLA plans and checkpoints (`sla.rules`, `orders.rules`); covered through `sla/*` goldens |
| `useSla`, `useBudget`, `useClock`, `currentSla`, `currentBudget`, `setSlaHours`, `addSla`, `removeSla`, `setShare`, `setBuffer`, `addOverride`, `removeOverride`, `setSlaClock`, `setPause` | redesign | SLA settings endpoints (BE-14) |
| `makeRegularisations`, `makeLateLog` | redesign | synthetic seed generators; real corrections and late marks come from punches (BE-25) |
| `absencePattern` | port with explicit inputs | `leave.rules.absence_pattern` (pattern window and threshold are now policy) |
| `currentTimeRules`, `useTimeRules`, `setTimeRule`, `resetTimeRules` | redesign | attendance and overtime policy rows (BE-25) |
| `useLedger`, `currentLedger`, `checkIn`, `checkOut`, `breakStart`, `breakEnd`, `decideCorrection`, `decideSwap`, `requestSwap`, `setWaived`, `resetTimeclock`, `useTimeclock`, `TimeclockProvider` | redesign | punches, corrections and swaps (BE-25) |
| `shiftByKey`, `shiftOf`, `hhmm`, `clockNow`, `ist`, `shiftHours`, `mins`, `hm`, `distance`, `withLocation` | redesign | display helpers and browser geolocation; the zone comes from `zoneinfo` |
| `onLeaveOn`, `availOn`, `managerOf`, `approvesFor`, `leaveCheck`, `CLASHRULES` | port with explicit inputs | `leave.rules.plan_request`, `cover_for`, P10 approvers |
| `compOffEarned`, `currentLeave`, `useLeave`, `currentLeavePolicy`, `useLeavePolicy`, `currentLeaveTypes`, `useLeaveTypes`, `fileLeave`, `decideLeave`, `cancelLeave`, `setLeavePolicy`, `leaveTypeKey`, `saveLeaveType`, `removeLeaveType`, `resetLeave`, `useLeaveBalance` | redesign | leave tables and ledger (BE-26); comp-off reads real requests (section 13) |
| `nextPayrollMonth`, `outstanding`, `isRepaid`, `openLoansFor`, `loanDeductionsFor`, `statusAfter`, `LOAN_POLICY`, `policyCheck`, `scheduleFor`, `recoveredInMonth`, `activityFor` | port | loans (BE-27 onward); take every input as an argument already |
| `useLoans`, `currentLoans`, `currentLoanPayments`, `requestLoan`, `decideLoan`, `recoverForRun`, `resetLoans` | redesign | loan tables (BE-27) |
| `monthOf`, `payableDays`, `ytd`, `paidStaff`, `payTotals`, `deductionParts`, `companyCost`, `stepIndex`, `nextRunAction` | port with explicit inputs | `payroll.rules.pay`, `views`, `runs` |
| `registerRows`, `payslipRows`, `payslipFileStem`, `registerFileStem` | port with explicit inputs | `payroll.rules.files`, `views` |
| `useOvertime`, `currentOvertime`, `claimOvertime`, `decideOvertime`, `resetOvertime` | redesign | overtime claims on attendance days (BE-25) |
| `useRuns`, `runOf`, `payCfgOf`, `LATEST_PAY_MONTH`, `runIn`, `runStateOf`, `setRunState`, `resetRuns` | redesign | pay runs frozen at approval (section 13, closed pay run) |
| `WORKFLOW_EDITOR`, `currentPayCfg`, `usePayCfg`, `setPayCfg`, `useProfile`, `setProfile`, `currentWorkspaces`, `useWorkspaces`, `setDateFormat`, `companyStore`, `keyOf`, `resetCompany`, `SEEDED_TENANT_ID` | redesign | company settings and rate tables (BE-12, BE-27) |
| `currentClients`, `useClients`, `saveClient`, `removeClient`, `CLIENT_EDITOR` | redesign | clients (BE-14) |
| `currentDepts`, `useDepartments`, `moveDept`, `saveDept`, `removeDept` | redesign | departments (BE-13) |
| `currentNaming`, `useNaming`, `stageName`, `useStageName`, `withStageName`, `namedStatus`, `setNaming`, `currentStatuses`, `useStatuses`, `statusName`, `statusColour`, `moveStatus`, `saveStatus`, `removeStatus` | redesign | statuses and stage names (BE-15) |
| `inr`, `inr2` | redesign | display formatting stays in the browser |
| `countyName`, `sameCounty`, `saveCounty`, `removeCounty`, `saveLink`, `linkTypeKey`, `saveLinkType`, `removeLinkType`, `moveLinkType`, `setCheckEvery`, `setCheckNotify`, `runLinkCheck`, `linkCheckRefusal`, `currentCounties`, `currentLinkTypes`, `currentCheck`, `useCoverage`, `resetCoverage`, `COUNTY_EDITOR`, `LINK_TYPE_EDITOR` | redesign | counties and link checks (BE-16, shipped) |
| `LSTATE`, `allLinks`, `isBrokenLink`, `isMissingLink`, `brokenLinks`, `useBrokenLinks`, `linkGaps`, `typeUsage`, `nextLinkCheck`, `linkStats`, `findCounty` | port | `counties.rules` |
| `INVOICE_MONTHS`, `EMPTY_RANGE`, `inRange`, `rangeMonth`, `monthInRange`, `rangeForMonth`, `normalise`, `RANGE_PRESETS`, `sameRange` | port | invoice list filters; month bounds in `invoices/month_bounds` |
| `invoicesNow`, `unbilledOrders`, `usePayments`, `paidSince`, `recordPayment`, `resetPayments` | redesign | invoice and payment tables (BE-33) |
| `currentLeads`, `useLeads`, `leadById`, `addLead`, `updateLead`, `resetLeads`, `lastTouch`, `leadAge`, `isStale`, `followUpCount` | redesign | leads table (BE-31); staleness itself is in `leads/staleness` |
| `logged`, `useOrderState`, `workingOn`, `orderStates`, `change`, `docsOf`, `orderById`, `arrivalOrder`, `nextOrderId`, `asArrival`, `addOrder`, `cameThroughIntake`, `allOrders`, `mayOpenOrder`, `ordersFor`, `orderLabel`, `assigneeOn`, `openExceptions`, `useOrders`, `orderAsEdited`, `partiesOf`, `ratingsOf`, `resetOrders` | redesign | order pipeline (BE-15); ids come from counters, not highest plus one |
| `SOON_HOURS`, `dueMeta`, `deliveryOf`, `orderChipKind`, `pastDue`, `pastDueCount`, `usePastDueCount`, `atRiskCount`, `openCount`, `stageCounts` | port with explicit inputs | `orders.rules.standing` and the dashboard counts; `orderState` itself is in `orders/state` |
| `onTime30`, `whereTheTimeWent`, `CAPACITY_AMBER`, `CAPACITY_RED`, `capacityTone` | port with explicit inputs | `reports` module (BE-34) |
| `stageWorkRefusal`, `headerRefusal`, `FINDINGS_WORK`, `DOC_WORK`, `addDoc`, `setDoc`, `setOrderField`, `targetBreach`, `setAssignee`, `setAssignments`, `addCost`, `NOTE_WORK`, `addNote`, `finishStage` | redesign | order writes with capabilities (BE-15) |
| `rateRefusal`, `ratedForSending`, `unratedStages`, `sendingRefusal`, `markRated`, `sessionQcEntries` | port with explicit inputs | `orders.rules.rate`, `unrated`, `rating_required` |
| `statusRefusal`, `statusChoices` | redesign | the transition table in `orders/rules.py` (BE-15) |
| `useQcRules`, `ruleOn`, `setQcRule`, `resetQcRules` | redesign | quality settings (P19) |
| `stageWorkOf`, `standing`, `reasonCounts`, `QC_SCALE`, `markTone`, `scoreBand`, `QC_CRITERIA`, `QC_RULES`, `averageText` | port | quality statistics (BE-34); the numeric parts are in `quality/summary` |
| `anniversaryIn`, `celebrationsOn`, `celebrationsWithin`, `wishIcon`, `wishFor`, `wishNote`, `aboutOther`, `whenWord` | port | people celebrations (pure; ported with the staff screens) |
| `suggestedEmail`, `staffProblem`, `newPerson`, `bankFor`, `useStaff`, `currentStaff`, `findPerson`, `personById`, `whoName`, `saveStaff`, `removeStaff` | port with explicit inputs | `staff.rules`; the identifier checks are in `staff/*` goldens |
| `thinDepts`, `alerts` | redesign | alerts (BE-35) |
| `roleOf`, `roleName`, `setServerAuthority`, `useAuthority`, `resetAuthority`, `authorityFor`, `can`, `refusal`, `STAFF_CAPABILITY`, `mayGrant`, `grantRefusal`, `rewordRefusal`, `staffRefusal`, `visibleNav`, `routeNeeds`, `mayVisit`, `decidesOwn`, `OWN_REQUEST` | port | `permissions.rules`, `core.floors` |
| `useRoles`, `usePerms`, `ADMIN_FLOOR`, `saveRole`, `removeRole`, `savePerm`, `removePerm`, `ADMIN_EMAIL`, `personByEmail`, `adminAccount`, `staffAccount`, `checkCredentials`, `signInOnSeed`, `readSession`, `startSession`, `endSession`, `SessionProvider`, `useSession` | redesign | in-house sign-in and roles (BE-07, BE-09) |
