-- Sample quiz for TESTING the new site: one question of each type, published for today (Sri Lanka date).
-- Safe to run again: it replaces the previous sample.

DELETE FROM questions WHERE quiz_id IN (SELECT id FROM (SELECT id FROM quizzes WHERE title = 'Sample Mixed Quiz (test)') t);
DELETE FROM quizzes WHERE title = 'Sample Mixed Quiz (test)';

INSERT INTO quizzes (title, publish_date, expires_at, time_limit, status, published_at, email_notified)
VALUES ('Sample Mixed Quiz (test)',
        DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')),
        TIMESTAMP(DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')), '23:59:59'),
        15, 'published', CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'), 1);

INSERT INTO questions (quiz_id, question, option_a, option_b, option_c, option_d, correct_answer, explanation, daily_type, daily_marks)
VALUES ((SELECT id FROM quizzes WHERE title = 'Sample Mixed Quiz (test)' ORDER BY id DESC LIMIT 1),
        'Which accounting concept assumes that a business will continue to operate in the foreseeable future?',
        'Going concern', 'Prudence', 'Materiality', 'Accrual', 'a',
        'The going concern concept assumes the business will continue operating, so assets are not valued as if it were closing down.',
        'mcq', 1.00);

INSERT INTO questions (quiz_id, question, option_a, correct_answer, explanation, daily_type, daily_marks, daily_model_answer, daily_tolerance)
VALUES ((SELECT id FROM quizzes WHERE title = 'Sample Mixed Quiz (test)' ORDER BY id DESC LIMIT 1),
        'Sales were Rs. 500,000 and cost of sales was Rs. 320,000. Calculate the gross profit (Rs.).',
        '', 'a', 'Gross profit = Sales - Cost of sales = 500,000 - 320,000.',
        'numeric', 2.00, '180000', 0.00);

INSERT INTO questions (quiz_id, question, option_a, correct_answer, explanation, daily_type, daily_marks, daily_model_answer, daily_marking_scheme)
VALUES ((SELECT id FROM quizzes WHERE title = 'Sample Mixed Quiz (test)' ORDER BY id DESC LIMIT 1),
        'Fill in the blank: Depreciation is the systematic allocation of the ________ of a non-current asset over its useful life.',
        '', 'a', 'Depreciable amount = cost less residual value.',
        'short_text', 2.00, 'depreciable amount (cost less residual value)',
        'Full marks for "depreciable amount" or "cost less residual value". Half marks for "cost" only.');

INSERT INTO questions (quiz_id, question, option_a, correct_answer, explanation, daily_type, daily_marks, daily_parts)
VALUES ((SELECT id FROM quizzes WHERE title = 'Sample Mixed Quiz (test)' ORDER BY id DESC LIMIT 1),
        'Kumara Traders bought goods for Rs. 80,000 and sold them for Rs. 100,000.',
        '', 'a', 'Profit = 100,000 - 80,000 = 20,000. As a percentage of sales this is the gross profit margin.',
        'structured', 2.00,
        '[{"label":"Calculate the profit (Rs.)","type":"numeric","model_answer":"20000","marking_scheme":"","marks":1,"tolerance":0},{"label":"Name the measure that expresses profit as a percentage of sales.","type":"short_text","model_answer":"Gross profit margin","marking_scheme":"Accept gross profit margin or gross profit percentage.","marks":1,"tolerance":0}]');
