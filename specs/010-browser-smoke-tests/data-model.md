# Data Model: Browser Smoke Tests

## Smoke observation

- Pressed state for forward, left, and right controls.
- Current aircraft bank and completed render-frame count.
- Read-only snapshot available only in explicitly selected smoke mode.

## Smoke run

- Trigger: pull request target branch.
- Prerequisite: successful existing checks.
- Outcome: browser initialization, graphics, interaction, and error-monitoring results.
