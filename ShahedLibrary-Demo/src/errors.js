class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.name = 'AppError';
  }
}

const fail = (status, message) => {
  throw new AppError(status, message);
};

module.exports = { AppError, fail };
