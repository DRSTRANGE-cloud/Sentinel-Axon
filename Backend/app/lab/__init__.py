"""Detection Lab: a read-only sandbox around the deterministic rules engine.

Nothing in this package writes to the database or touches ingestion. It evaluates synthetic or
already-stored events in memory with an optional modified RuleConfig.
"""
