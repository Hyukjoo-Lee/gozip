package com.gozip.backend.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class ApiExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(
    ApiExceptionHandler.class
  );

  public record ErrorResponse(String code, String message) {}

  @ExceptionHandler(ApiException.class)
  ResponseEntity<ErrorResponse> handle(ApiException error) {
    return response(error.status(), error.getMessage());
  }

  @ExceptionHandler({
    OptimisticLockingFailureException.class,
    DataIntegrityViolationException.class,
  })
  ResponseEntity<ErrorResponse> conflict(Exception error) {
    return response(
      HttpStatus.CONFLICT,
      "다른 사람이 먼저 고쳤습니다. 새로고침 후 다시 확인해 주세요."
    );
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  ResponseEntity<ErrorResponse> invalidJson(Exception error) {
    return response(HttpStatus.BAD_REQUEST, "저장할 내용을 확인해 주세요.");
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<ErrorResponse> notFound(Exception error) {
    return response(HttpStatus.NOT_FOUND, "요청한 주소를 찾을 수 없습니다.");
  }

  @ExceptionHandler(MaxUploadSizeExceededException.class)
  ResponseEntity<ErrorResponse> tooLarge(Exception error) {
    return response(
      HttpStatus.PAYLOAD_TOO_LARGE,
      "사진이 너무 큽니다(20MB 이하)."
    );
  }

  @ExceptionHandler(ServletRequestBindingException.class)
  ResponseEntity<ErrorResponse> missingParameter(Exception error) {
    return response(HttpStatus.BAD_REQUEST, "요청할 내용을 확인해 주세요.");
  }

  @ExceptionHandler(ErrorResponseException.class)
  ResponseEntity<ErrorResponse> requestError(ErrorResponseException error) {
    return response(
      HttpStatus.valueOf(error.getStatusCode().value()),
      "요청할 주소와 내용을 확인해 주세요."
    );
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<ErrorResponse> unexpected(Exception error) {
    if (error instanceof org.springframework.web.ErrorResponse requestError) {
      return response(
        HttpStatus.valueOf(requestError.getStatusCode().value()),
        "요청할 주소와 내용을 확인해 주세요."
      );
    }
    log.error("API 처리 실패: {}", error.getClass().getSimpleName());
    return response(
      HttpStatus.INTERNAL_SERVER_ERROR,
      "처리하지 못했습니다. 잠시 후 다시 시도해 주세요."
    );
  }

  private ResponseEntity<ErrorResponse> response(
    HttpStatus status,
    String message
  ) {
    return ResponseEntity.status(status).body(
      new ErrorResponse(status.name(), message)
    );
  }
}
