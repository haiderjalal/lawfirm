-- Starter firm templates. Placeholders are filled from the case record at draft time:
-- {{case_reference}} {{case_title}} {{court}} {{jurisdiction}} {{client_name}} {{lead_lawyer}}
-- {{opened_on}} {{next_hearing}} {{today}}
-- Edit or add more from the Templates page (partners/admins).

insert into document_templates (name, practice_area, language, body)
select * from (values
  ('Legal Notice (General)', 'General', 'en',
   'LEGAL NOTICE

Reference: {{case_reference}}
Date: {{today}}

To: {{client_name}}

Under instructions from our client, we give you notice regarding the matter titled "{{case_title}}" before the {{court}} ({{jurisdiction}}).

You are required to comply with the demands set out below within fifteen (15) days of receipt of this notice, failing which our client shall be constrained to initiate appropriate legal proceedings at your cost and risk.

[Demands to be inserted by the advocate]

Issued by: {{lead_lawyer}}
Advocate for the client'),

  ('Application for Adjournment', 'Litigation', 'en',
   'IN THE {{court}}

Case: {{case_title}}
File No.: {{case_reference}}

APPLICATION FOR ADJOURNMENT

Respectfully submitted:

1. That the matter is fixed for hearing on {{next_hearing}}.
2. That the counsel for the applicant requires further time to prepare the case file.
3. That no prejudice shall be caused to the opposite party if the adjournment is granted.

It is therefore prayed that the matter may kindly be adjourned to a convenient date.

Advocate: {{lead_lawyer}}
Date: {{today}}'),

  ('Vakalat / Legal Notice (Urdu)', 'General', 'ur',
   'عدالت میں: {{court}}

کیس عنوان: {{case_title}}
کیس ریفرنس: {{case_reference}}

قانونی نوٹس

مؤکل {{client_name}} کی ہدایت پر آپ کو مطلع کیا جاتا ہے کہ مذکورہ بالا معاملے کے سلسلے میں مطالبات پندرہ (15) دن کے اندر پورے کیے جائیں، بصورت دیگر مؤکل کو قانونی چارہ جوئی کا حق استعمال کرنا ہوگا۔

تاریخ: {{today}}

وکیل: {{lead_lawyer}}')
) as v(name, practice_area, language, body)
where not exists (select 1 from document_templates);
