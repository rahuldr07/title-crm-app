# Salary deduction structure (from the owner, 29 Sep 2026)

Input for payroll (BE-27, a later phase). Stored as editable, effective-dated slabs per company,
never hard-coded (PRD correction D3).

| Monthly gross | PF | ESI (employee) | Professional tax |
|---|---|---|---|
| Above ₹22,000 | 12% | none | ₹200 |
| Below ₹20,000 | 12% | 0.75% | ₹150 |
| Below ₹10,000 | 12% | 0.75% | ₹0 |

## Open questions for the owner

1. **₹20,000 to ₹22,000 is not covered.** Which row applies? (Statutory ESI stops above ₹21,000.)
2. **Exact edges:** is ₹10,000 exactly in the ₹0 or the ₹150 slab? ₹20,000 exactly? ₹22,000 exactly?
3. **PF 12% of what?** Basic (plus DA), or the whole gross? Capped at the PF wage ceiling
   (₹15,000, now ₹25,000), or on full pay?
4. **Which state?** These PT slabs match Telangana / Andhra Pradesh style, not Karnataka (which
   charges nothing below ₹25,000). One office state, or several?
5. **Employer share:** employer PF 12% and employer ESI 3.25% on top, as cost to the company?
