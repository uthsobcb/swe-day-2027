# Permission matrix

Generated from `server/config/permissions.ts` by `npm run docs:generate`. Do not edit by hand.

Segment-scoped roles act only in the segments of their assignment, checkpoint-scoped roles only at their checkpoints; an empty scope grants nothing. A role assignment may add extra permissions and may expire. Participants act only on their own records (ownership checks in each service), and records a caller may not see answer 404.

| Permission | Participant | Super administrator | Event administrator | Registration manager | Finance manager | Segment coordinator | Judge | Check-in volunteer | Resource volunteer | Content manager |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `registration.read` |  | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |
| `registration.approve` |  | ✓ | ✓ | ✓ |  |  |  |  |  |  |
| `registration.reject` |  | ✓ | ✓ | ✓ |  |  |  |  |  |  |
| `participant.read` |  | ✓ | ✓ | ✓ | ✓ | ✓ |  |  |  |  |
| `participant.update` |  | ✓ | ✓ | ✓ |  |  |  |  |  |  |
| `payment.read` |  | ✓ | ✓ |  | ✓ |  |  |  |  |  |
| `payment.verify` |  | ✓ | ✓ |  | ✓ |  |  |  |  |  |
| `payment.refund` |  | ✓ | ✓ |  | ✓ |  |  |  |  |  |
| `ticket.read` |  | ✓ | ✓ | ✓ |  |  |  |  |  |  |
| `ticket.issue` |  | ✓ | ✓ | ✓ |  |  |  |  |  |  |
| `ticket.revoke` |  | ✓ | ✓ | ✓ |  |  |  |  |  |  |
| `checkpoint.verify` |  | ✓ | ✓ |  |  |  |  | ✓ | ✓ |  |
| `checkpoint.consume` |  | ✓ | ✓ |  |  |  |  | ✓ | ✓ |  |
| `checkpoint.manage` |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `segment.create` |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `segment.update` |  | ✓ | ✓ |  |  | ✓ |  |  |  |  |
| `segment.publish` |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `team.manage` |  | ✓ | ✓ |  |  | ✓ |  |  |  |  |
| `submission.read` |  | ✓ | ✓ |  |  | ✓ |  |  |  |  |
| `submission.review` |  | ✓ | ✓ |  |  | ✓ |  |  |  |  |
| `judge.assign` |  | ✓ | ✓ |  |  | ✓ |  |  |  |  |
| `evaluation.submit` |  | ✓ | ✓ |  |  |  | ✓ |  |  |  |
| `result.approve` |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `result.publish` |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `announcement.manage` |  | ✓ | ✓ |  |  | ✓ |  |  |  | ✓ |
| `certificate.issue` |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `certificate.revoke` |  | ✓ | ✓ |  |  |  |  |  |  |  |
| `report.export` |  | ✓ | ✓ | ✓ | ✓ |  |  |  |  |  |
| `staff.manage` |  | ✓ |  |  |  |  |  |  |  |  |
| `settings.manage` |  | ✓ |  |  |  |  |  |  |  |  |
| `audit.read` |  | ✓ | ✓ |  |  |  |  |  |  |  |

## Scopes

- **Participant** (`participant`): global scope.
- **Super administrator** (`superAdmin`): global scope.
- **Event administrator** (`eventAdmin`): global scope.
- **Registration manager** (`registrationManager`): global scope.
- **Finance manager** (`financeManager`): global scope.
- **Segment coordinator** (`segmentCoordinator`): segment scope.
- **Judge** (`judge`): segment scope.
- **Check-in volunteer** (`checkInVolunteer`): checkpoint scope.
- **Resource volunteer** (`resourceVolunteer`): checkpoint scope.
- **Content manager** (`contentManager`): global scope.
