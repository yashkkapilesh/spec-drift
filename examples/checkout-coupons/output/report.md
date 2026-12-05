### spec-drift: Built as specified: 5 of 5 requirements in tolerance

**Spec fidelity 100%** for main..coupons against `specs/coupons.feature`. Every requirement the change touches is in tolerance, including 2 measured values, and no file changes behaviour the spec does not describe.

| Spec fidelity | In tolerance | Out of tolerance | Unspecified files | Not touched |
| ---: | ---: | ---: | ---: | ---: |
| **100%** | 5 | 0 | 0 | 0 |

<details><summary>In tolerance (5)</summary>

| ID | Requirement | Evidence | Test | Confidence |
| --- | --- | --- | --- | ---: |
| AC-1 | Apply a valid coupon: Given a cart with a subtotal of 100 dollars When the shopper applies the coupon SPRING10 Then the order total is reduced by the coupon discount | `src/checkout/coupons.py:17` apply_coupon: shares the terms app, valid, coupon, subtotal | `tests/test_coupons.py:6` | 88% |
| AC-2 | Coupon codes are case-insensitive: When the shopper applies the coupon "spring10" Then the code is treated the same as "SPRING10" | `src/checkout/coupons.py:12` normalize_code: shares the terms coupon, cod, cas, insensitiv | `tests/test_coupons.py:11` | 80% |
| AC-3 | Reject an expired coupon: Given the coupon WINTER expired yesterday When the shopper applies it Then the shopper sees "This code has expired" | `src/checkout/coupons.py:17` apply_coupon: shows "This code has expired"; shares the terms expir, coupon, app, cod | `tests/test_coupons.py:16` | 88% |
| AC-4 | One coupon per order: Given an order that already has a coupon When the shopper applies a second coupon Then the order keeps at most 1 coupon (measured 1 coupon, nominal ≤ 1 coupon) | `src/checkout/coupons.py:5` MAX_COUPONS_PER_ORDER = 1 | none | 85% |
| AC-5 | Discount is capped: Given a coupon worth 70 percent When the shopper applies it Then the discount is at most 50 percent of the subtotal (measured 50%, nominal ≤ 50%) | `src/checkout/coupons.py:4` MAX_DISCOUNT_PERCENT = 50 | `tests/test_coupons.py:21` | 85% |

</details>

<sub>Spec fidelity = 5 in tolerance / (5 + 0 out of tolerance + 0 unspecified files) = 100%. Deterministic, generated locally by [spec-drift](https://github.com/yashkkapilesh/spec-drift) 0.1.0.</sub>
