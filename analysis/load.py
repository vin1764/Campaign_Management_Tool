import pandas as pd
X='/home/claude/risa/data/attendee.xlsx'
def load():
    sheets=pd.read_excel(X,sheet_name=None)
    out={}
    for k,v in sheets.items():
        v=v.dropna(how='all')
        out[k]=v
    return out
