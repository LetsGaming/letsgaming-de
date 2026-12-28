# 0020: A visit needs evidence a program cannot copy

**Status:** Accepted · 2026-12-27 · amends the classes of [0019](./0019-visits-in-memory.md)

## Context

In the first week of the visit model the dashboard counted 45 human visits. Five
had a report of "interaction", and that report was sent as soon as a section was
visible, so on page load. The other 40 counted as human on their request headers
alone, and on several days no in-page script ran at all. A test with labelled
clients showed that a request with copied browser headers and a headless browser
both counted as people.

## Decision

- Headers never make a visit human. **Likely human** needs a rendered page: an
  image the stylesheet asks for, a script report or a data request.
- **High confidence** needs a mouse, key or touch event marked real by the browser.
- A window without a screen around it, and an address of a cloud provider, stay
  **unconfirmed** unless there is input.
- Script reports and the image go to the site's own host and are passed on, so
  they come from the same address as the page.

## Consequences

- The human figure is lower. Stored counters keep their old class. The dashboard
  says from when the new definition applies and does not compare across it.
- A headless browser on a home connection that fakes a screen still passes.
- A person who blocks images and scripts is shown as unconfirmed.
- The image is one more request per page view.

## Alternatives rejected

- **Count only visits with input.** A person who reads and leaves would vanish.
- **A token in the image address**, to prove the page and the request belong
  together. It is an identifier per page view.
- **More header rules.** Any header a browser sends can be sent by a program.
- **Reading the graphics card or fonts** to spot headless browsers. That is
  fingerprinting.
