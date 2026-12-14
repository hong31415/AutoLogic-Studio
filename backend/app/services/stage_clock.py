"""Exclusive server-side wall times, separate from client transfer and database persistence."""
from time import perf_counter_ns


class StageClock:
    def __init__(self):
        self.last = perf_counter_ns()
        self.stages = {}

    def mark(self, key):
        now = perf_counter_ns()
        self.stages[key] = round((now-self.last)/1_000_000, 3)
        self.last = now

    def snapshot(self):
        return {"stages_ms":dict(self.stages), "total_ms":round(sum(self.stages.values()),3)}
