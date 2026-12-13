# Database

Generated from `server/models` by `npm run docs:generate`. Do not edit by hand. Every collection has `createdAt`/`updatedAt` unless noted, and `strict: "throw"` rejects unknown fields.

## Announcement

References: `eventId` → EventSettings, `segmentId` → Segment, `createdBy` → User, `updatedBy` → User.

Indexes:
- `{"eventId":1,"publicationStatus":1,"publishedAt":-1}`
- `{"publicationStatus":1,"scheduledAt":1}`

## AuditLog

References: `actorId` → User.

Indexes:
- `{"resourceType":1,"resourceId":1,"timestamp":-1}`
- `{"actorId":1,"timestamp":-1}`
- `{"timestamp":-1}`

## AuthToken

References: `userId` → User.

Indexes:
- `{"tokenHash":1}` (unique)
- `{"expiresAt":1}` (TTL 0s)
- `{"userId":1,"purpose":1}`

## Certificate

References: `eventId` → EventSettings, `participantId` → Participant, `segmentId` → Segment, `approvedBy` → User, `issuedBy` → User.

Indexes:
- `{"certificateReference":1}` (unique)
- `{"participantId":1,"certificateType":1,"segmentId":1}` (unique)
- `{"verificationTokenHash":1}` (unique, partial {"verificationTokenHash":{"$type":"string"}})
- `{"eventId":1,"status":1}`

## CheckIn

References: `eventId` → EventSettings, `ticketId` → Ticket, `registrationId` → Registration, `participantId` → Participant, `checkpointId` → Checkpoint, `entitlementId` → Entitlement, `verifiedBy` → User.

Indexes:
- `{"registrationId":1,"checkpointId":1,"useNumber":1}` (unique)
- `{"idempotencyKey":1}` (unique, partial {"idempotencyKey":{"$type":"string"}})
- `{"checkpointId":1,"verifiedAt":-1}`
- `{"ticketId":1}`
- `{"eventId":1,"verifiedAt":-1}`

## Checkpoint

References: `eventId` → EventSettings, `venueId` → Venue, `segmentId` → Segment.

Indexes:
- `{"eventId":1,"slug":1}` (unique)

## Counter

References: none.

Indexes:

## Entitlement

References: `eventId` → EventSettings, `registrationId` → Registration.

Indexes:
- `{"registrationId":1,"resourceType":1}` (unique)
- `{"eventId":1,"resourceType":1}`

## Evaluation

References: `judgeAssignmentId` → JudgeAssignment, `judgeId` → User, `segmentId` → Segment, `submissionId` → Submission.

Indexes:
- `{"judgeAssignmentId":1}` (unique, partial {"status":{"$in":["draft","submitted","reopened"]}})
- `{"submissionId":1,"status":1}`
- `{"judgeId":1}`

## EventSettings

References: none.

Indexes:
- `{"eventSlug":1}` (unique)

## JudgeAssignment

References: `judgeId` → User, `segmentId` → Segment, `submissionId` → Submission, `assignedBy` → User.

Indexes:
- `{"submissionId":1,"judgeId":1}` (unique, partial {"status":"active"})
- `{"judgeId":1,"status":1}`
- `{"segmentId":1,"status":1}`

## Notification

References: `userId` → User.

Indexes:
- `{"userId":1,"dedupeKey":1}` (unique)
- `{"userId":1,"_id":-1}`
- `{"userId":1,"readAt":1}`

## Outbox

References: none.

Indexes:
- `{"idempotencyKey":1}` (unique)
- `{"status":1,"nextAttemptAt":1}`

## Participant

References: `userId` → User, `avatarAttachmentId` → Attachment.

Indexes:
- `{"userId":1}` (unique)
- `{"participantReference":1}` (unique)
- `{"universityKey":1,"studentId":1}` (unique, partial {"studentId":{"$gt":""}})
- `{"fullName":"text","studentId":"text","participantReference":"text"}`

## Payment

References: `eventId` → EventSettings, `registrationId` → Registration, `segmentId` → Segment, `participantId` → Participant, `verifiedBy` → User.

Indexes:
- `{"paymentReference":1}` (unique)
- `{"registrationId":1,"segmentId":1}` (unique)
- `{"providerTransactionId":1}` (unique, partial {"providerTransactionId":{"$type":"string"}})
- `{"eventId":1,"status":1,"createdAt":-1}`

## RateLimitBucket

References: none.

Indexes:
- `{"expiresAt":1}` (TTL 0s)

## Registration

References: `eventId` → EventSettings, `participantId` → Participant, `selectedSegmentIds` → Segment, `reviewedBy` → User.

Indexes:
- `{"registrationReference":1}` (unique)
- `{"eventId":1,"participantId":1}` (unique, partial {"registrationStatus":{"$in":["draft","pending","confirmed"]}})
- `{"eventId":1,"registrationStatus":1,"registeredAt":-1}`
- `{"eventId":1,"paymentStatus":1}`
- `{"participantId":1}`
- `{"reservationExpiresAt":1}` (partial {"registrationStatus":"pending"})

## Result

References: `segmentId` → Segment, `submissionId` → Submission, `teamId` → Team, `participantId` → Participant.

Indexes:
- `{"segmentId":1,"calculationVersion":1,"submissionId":1}` (unique)
- `{"submissionId":1,"calculationVersion":1}`

## ResultSet

References: `eventId` → EventSettings, `segmentId` → Segment, `approvedBy` → User.

Indexes:
- `{"segmentId":1}` (unique)

## RoleAssignment

References: `userId` → User, `eventId` → EventSettings, `assignedBy` → User, `revokedBy` → User.

Indexes:
- `{"userId":1,"revokedAt":1}`
- `{"role":1,"revokedAt":1}`

## Rubric

References: `eventId` → EventSettings, `segmentId` → Segment, `updatedBy` → User.

Indexes:
- `{"segmentId":1}` (unique)

## ScheduleActivity

References: `eventId` → EventSettings, `segmentIds` → Segment, `venueIds` → Venue, `coordinatorId` → User.

Indexes:
- `{"eventId":1,"key":1}` (unique)
- `{"eventId":1,"publicationStatus":1,"localStartTime":1}`

## Segment

References: `eventId` → EventSettings, `submissionFormId` → SubmissionForm, `rubricId` → Rubric, `venueIds` → Venue, `createdBy` → User.

Indexes:
- `{"eventId":1,"slug":1}` (unique)
- `{"eventId":1,"publicationStatus":1}`

## SegmentRegistration

References: `eventId` → EventSettings, `participantId` → Participant, `registrationId` → Registration, `segmentId` → Segment, `teamId` → Team, `approvedBy` → User.

Indexes:
- `{"participantId":1,"segmentId":1}` (unique)
- `{"segmentId":1,"status":1}`
- `{"registrationId":1}`

## Submission

References: `eventId` → EventSettings, `segmentId` → Segment, `teamId` → Team, `participantId` → Participant.

Indexes:
- `{"submissionReference":1}` (unique)
- `{"segmentId":1,"teamId":1}` (unique, partial {"ownerType":"team"})
- `{"segmentId":1,"participantId":1}` (unique, partial {"ownerType":"individual"})
- `{"segmentId":1,"status":1}`

## SubmissionForm

References: `eventId` → EventSettings, `segmentId` → Segment, `updatedBy` → User.

Indexes:
- `{"segmentId":1}` (unique)

## Team

References: `eventId` → EventSettings, `segmentId` → Segment, `leaderParticipantId` → Participant.

Indexes:
- `{"teamReference":1}` (unique)
- `{"segmentId":1,"nameKey":1}` (unique, partial {"nameKey":{"$type":"string"}})
- `{"joinCode":1}` (unique, partial {"joinCode":{"$type":"string"}})
- `{"members.participantId":1}`
- `{"segmentId":1,"status":1}`
- `{"leaderParticipantId":1}`

## TeamInvitation

References: `teamId` → Team, `participantId` → Participant, `invitedBy` → Participant.

Indexes:
- `{"teamId":1,"participantId":1}` (unique, partial {"status":"pending"})
- `{"participantId":1,"status":1}`

## Ticket

References: `eventId` → EventSettings, `registrationId` → Registration, `participantId` → Participant, `revokedBy` → User.

Indexes:
- `{"registrationId":1}` (unique)
- `{"ticketReference":1}` (unique)
- `{"credentialHash":1}` (unique)
- `{"previousCredentialHashes":1}`
- `{"participantId":1}`
- `{"eventId":1,"status":1,"createdAt":-1}`

## User

References: none.

Indexes:
- `{"normalizedEmail":1}` (unique)
- `{"accountStatus":1}`

## Venue

References: `eventId` → EventSettings.

Indexes:
- `{"eventId":1,"key":1}` (unique)
