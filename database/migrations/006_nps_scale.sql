BEGIN;
ALTER TABLE customer_feedback DROP CONSTRAINT IF EXISTS customer_feedback_rating_check;
ALTER TABLE customer_feedback ADD CONSTRAINT customer_feedback_rating_check CHECK (rating >= 0 AND rating <= 10);
COMMENT ON COLUMN customer_feedback.rating IS 'NPS score from 0 to 10';
COMMIT;
