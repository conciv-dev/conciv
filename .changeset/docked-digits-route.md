---
'@conciv/mascot': patch
---

The binary digits follow the robot when it moves: before each digit leaves, the emitter re-reads the room and re-plans if the robot or the obstacle moved, so a panel that opens while the agent works no longer sends the digits a panel's width across the page. Every digit now moves at the plain rise's speed (54px in 2.2s), so a flight lasts its path length over that speed and long flights stream evenly. A lane more than one run away never wins, so the digits never crawl to a far edge; with no open lane they take a short run toward the roomier side, and inside a panel that holds the robot (docked left, top or bottom, or the phone sheet) that run drifts down into the empty space beside the mascot instead of over the controls. A short run that would brush the bottom of a floating panel above the robot slopes down beside the mascot the same way.
