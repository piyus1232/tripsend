export class AppError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found") {
    super(message, 404, "NOT_FOUND");
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super(message, 403, "FORBIDDEN");
  }
}

export class InvalidInviteError extends AppError {
  constructor(message = "Invalid invite") {
    super(message, 400, "INVITE_INVALID");
  }
}

export class InviteExpiredError extends AppError {
  constructor() {
    super("Invite has expired", 410, "INVITE_EXPIRED");
  }
}

export class InviteRevokedError extends AppError {
  constructor() {
    super("Invite has been revoked", 410, "INVITE_REVOKED");
  }
}

export class InviteExhaustedError extends AppError {
  constructor() {
    super("Invite has reached its usage limit", 410, "INVITE_EXHAUSTED");
  }
}

export class InvalidMediaError extends AppError {
  constructor(message = "Invalid file metadata") {
    super(message, 400, "MEDIA_INVALID");
  }
}

export class InvalidTripError extends AppError {
  constructor(message = "Invalid trip operation") {
    super(message, 400, "TRIP_INVALID");
  }
}

export class UploadVerificationError extends AppError {
  constructor(message = "Upload could not be verified") {
    super(message, 422, "MEDIA_UPLOAD_UNVERIFIED");
  }
}

export class ExportLimitError extends AppError {
  constructor(message = "Export request exceeds the allowed limits") {
    super(message, 400, "EXPORT_LIMIT_EXCEEDED");
  }
}

export class ExportNotReadyError extends AppError {
  constructor(message = "Export is not ready yet") {
    super(message, 409, "EXPORT_NOT_READY");
  }
}

export class InvalidExpenseGroupError extends AppError {
  constructor(message = "Invalid expense group request") {
    super(message, 400, "EXPENSE_GROUP_INVALID");
  }
}

export class ExpenseGroupNotEmptyError extends AppError {
  constructor(message = "This group still has expenses") {
    super(message, 409, "EXPENSE_GROUP_NOT_EMPTY");
  }
}

export class InvalidExpenseError extends AppError {
  constructor(message = "Invalid expense request") {
    super(message, 400, "EXPENSE_INVALID");
  }
}

export class InvalidSettlementError extends AppError {
  constructor(message = "Invalid settlement request") {
    super(message, 400, "SETTLEMENT_INVALID");
  }
}

export class ReelLimitError extends AppError {
  constructor(message = "Reel request exceeds the allowed limits") {
    super(message, 400, "REEL_LIMIT_EXCEEDED");
  }
}

export class ReelNotReadyError extends AppError {
  constructor(message = "Reel is not ready yet") {
    super(message, 409, "REEL_NOT_READY");
  }
}
