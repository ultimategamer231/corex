# Moving a school's students in from Excel

For the "data migration" service on the website. It adds students, puts each in a class of the
current academic year and links one guardian. Student numbers are given by Corex, in the order of
the file. Fees, old balances and grades are not part of it.

## 1. Before you start

- The school's system exists, with its academic year, grade levels and classes
  (**Classes** in the menu).
- The file stays on your computer. It holds children's personal data: never put it in the
  repository, a chat or GitHub. Delete it when the school has confirmed the result.
- For a real school, make a backup first (`pnpm db:backup`, `docs/restore.md`).

## 2. Prepare the file

One row per student, with these names in the first row. Columns you do not have can be left out.

| Column                                                                           | Needed   | Notes                                                                  |
| -------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------- |
| `first_name`, `last_name`                                                        | Yes      |                                                                        |
| `class`                                                                          | Yes      | As in Corex: grade level and class name, for example `Grade 7 A`       |
| `middle_name`, `phone`, `address`, `nationality`, `previous_school`              | No       |                                                                        |
| `sex`                                                                            | No       | `female`, `male`, `girl`, `boy`, `f` or `m`                            |
| `date_of_birth`                                                                  | No       | Best as `2013-05-01`. For `01/05/2013` you say which number is the day |
| `guardian_first_name`, `guardian_last_name`                                      | Together | Both, or no guardian at all                                            |
| `guardian_relationship`, `guardian_phone`, `guardian_whatsapp`, `guardian_email` | No       | Same name and phone means the same person, for brothers and sisters    |

In Excel choose **Save as**, then **CSV UTF-8**. The plain "CSV" spoils names such as Zoé, and
is refused.

## 3. Check, then save

```bash
pnpm school:import --schema <name> --file students.csv --project <label>              # only checks
pnpm school:import --schema <name> --file students.csv --project <label> --save yes   # saves
```

Add `--dates day-first` or `--dates month-first` when dates look like `01/05/2013`.

The check lists each problem by row number and column. One problem stops the whole file, so the
school never ends up half filled. Compare the number of students per class with the school's own
list before saving. Running the same file twice adds nobody: students who are already there (same
name and date of birth) are refused. Two different children with the same name need their dates of
birth in the file.
