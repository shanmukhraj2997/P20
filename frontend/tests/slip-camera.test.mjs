import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  validateSlipFile,
  formatCameraError,
  MAX_SLIP_FILE_SIZE_BYTES,
} from '../lib/slipValidation.js';

describe('Permission Slip File Validation & Camera Error Handling', () => {
  it('accepts valid PDF, JPG, and PNG permission slip files up to 10MB', () => {
    assert.strictEqual(validateSlipFile({ name: 'slip.pdf', size: 1024, type: 'application/pdf' }).valid, true);
    assert.strictEqual(validateSlipFile({ name: 'photo.jpg', size: 204800, type: 'image/jpeg' }).valid, true);
    assert.strictEqual(validateSlipFile({ name: 'scan.PNG', size: 512000, type: 'image/png' }).valid, true);
  });

  it('rejects empty, oversized (>10MB), and unsupported file types', () => {
    assert.strictEqual(validateSlipFile(null).valid, false);
    assert.strictEqual(validateSlipFile({ name: 'empty.jpg', size: 0, type: 'image/jpeg' }).valid, false);
    assert.strictEqual(
      validateSlipFile({ name: 'huge.jpg', size: MAX_SLIP_FILE_SIZE_BYTES + 1, type: 'image/jpeg' }).valid,
      false
    );
    assert.strictEqual(
      validateSlipFile({ name: 'script.sh', size: 500, type: 'application/x-sh' }).valid,
      false
    );
  });

  it('formats camera permission denial, missing hardware, and busy camera gracefully', () => {
    assert.match(formatCameraError({ name: 'NotAllowedError' }), /permission was denied/i);
    assert.match(formatCameraError({ name: 'NotFoundError' }), /no accessible camera/i);
    assert.match(formatCameraError({ name: 'NotReadableError' }), /in use/i);
  });
});
