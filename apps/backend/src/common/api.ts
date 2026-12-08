import { applyDecorators } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';

export const ApiProtected = () => applyDecorators(ApiBearerAuth(),
  ApiResponse({ status: 400, description: 'Invalid DTO, UUID, or unsupported field.' }),
  ApiResponse({ status: 401, description: 'Missing, expired, invalid or revoked Bearer token.' }),
  ApiResponse({ status: 403, description: 'Current database role does not permit this action.' }),
  ApiResponse({ status: 404, description: 'Resource absent or inaccessible.' }),
  ApiResponse({ status: 409, description: 'Conflict with current resource state.' }),
  ApiResponse({ status: 503, description: 'Required dependency unavailable.' }));
