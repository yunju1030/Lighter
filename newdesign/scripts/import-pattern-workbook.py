"""Export the read-only Lighter workbook into the local personal ZIP inputs."""
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

from openpyxl import load_workbook


def export(source: Path, destination: Path) -> None:
    workbook = load_workbook(source, data_only=True)
    taxonomy = []
    for row in workbook.worksheets[0].iter_rows(min_row=7):
        identifier, category, name, definition, count = (cell.value for cell in row[1:6])
        if identifier and name:
            taxonomy.append(dict(id=str(identifier), category=category, name=name, definition=definition,
                                 expectedCases=count, row=row[1].row))
    by_name = {item["name"]: item for item in taxonomy}
    cases = []
    for sheet in workbook.worksheets[1:]:
        for row in sheet.iter_rows(min_row=7):
            summary, color, identifier, kind = row[1:5]
            if not isinstance(identifier.value, str) or not identifier.value.startswith("Lt"):
                continue
            cases.append(dict(id=identifier.value, type=sheet.title, typeId=by_name[sheet.title]["id"],
                              summary=summary.value, kind=kind.value, color=color.value,
                              sourceNote=summary.comment.text if summary.comment else None,
                              sheet=sheet.title, cell=summary.coordinate))
    assert len(taxonomy) == len(by_name) == 13
    assert len(cases) == len({item["id"] for item in cases}) == 888
    assert Counter(item["type"] for item in cases) == {item["name"]: item["expectedCases"] for item in taxonomy}
    assert Counter(item["kind"] for item in cases) == {"기존 사례": 58, "서비스 가상 사례": 700, "일반화 사례": 130}
    assert Counter(item["color"] for item in cases) == {"빨강": 252, "노랑": 597, "X": 39}
    provenance = dict(workbook=source.name, sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                      sheet=workbook.worksheets[0].title, types=taxonomy)
    for name, data in (("personal-taxonomy.json", provenance), ("pattern-cases.json", cases)):
        destination.joinpath(name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(taxonomy)} types, {len(cases)} cases, {sum(bool(x['sourceNote']) for x in cases)} source notes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    args = parser.parse_args()
    export(args.workbook, Path(__file__).resolve().parents[1] / "data")
