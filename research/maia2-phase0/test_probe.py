"""Synthetic distribution fixtures; no model weights or chess dependency."""
import math
import unittest
from probe import validate_distribution


class DistributionValidationTest(unittest.TestCase):
    def test_rounded_distribution_is_accepted(self):
        # Upstream rounds each entry; these 20 entries sum to 0.9999.
        probs = {str(i): 0.05 for i in range(19)} | {'19': 0.0499}
        validate_distribution(probs, set(probs))

    def test_invalid_distributions_are_rejected(self):
        fixtures = [({'a': 0.4, 'b': 0.4}, {'a', 'b'}),
                    ({'a': math.nan}, {'a'}),
                    ({'a': 1.1, 'b': -0.1}, {'a', 'b'}),
                    ({'a': 1.0}, {'a', 'b'})]
        for probs, legal in fixtures:
            with self.subTest(probs=probs), self.assertRaises(ValueError):
                validate_distribution(probs, legal)


if __name__ == '__main__':
    unittest.main()
