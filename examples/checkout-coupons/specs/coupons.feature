Feature: Coupon codes at checkout
  Shoppers can enter one coupon code on the payment step to get a percentage off their order.

  Scenario: Apply a valid coupon
    Given a cart with a subtotal of 100 dollars
    When the shopper applies the coupon SPRING10
    Then the order total is reduced by the coupon discount

  Scenario: Coupon codes are case-insensitive
    When the shopper applies the coupon "spring10"
    Then the code is treated the same as "SPRING10"

  Scenario: Reject an expired coupon
    Given the coupon WINTER expired yesterday
    When the shopper applies it
    Then the shopper sees "This code has expired"

  Scenario: One coupon per order
    Given an order that already has a coupon
    When the shopper applies a second coupon
    Then the order keeps at most 1 coupon

  Scenario: Discount is capped
    Given a coupon worth 70 percent
    When the shopper applies it
    Then the discount is at most 50 percent of the subtotal
