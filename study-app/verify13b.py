# 13강 2회차: 기저 x cos(ln x), x sin(ln x) → ODE (방법1 두 기저 대입, 방법2 보조방정식 근 + 론스키안)
from sympy import symbols, cos, sin, log, diff, simplify, solve, I
x = symbols('x', positive=True); m = symbols('m')
b1, b2 = x*cos(log(x)), x*sin(log(x))
cands = {"ans x^2y''-xy'+2y": lambda y: x**2*diff(y,x,2) - x*diff(y,x) + 2*y,
         "y''-2y'+2y": lambda y: diff(y,x,2) - 2*diff(y,x) + 2*y,
         "x^2y''-2xy'+2y": lambda y: x**2*diff(y,x,2) - 2*x*diff(y,x) + 2*y,
         "x^2y''+xy'+2y": lambda y: x**2*diff(y,x,2) + x*diff(y,x) + 2*y}
for nm, L in cands.items():
    print(nm, "->", simplify(L(b1)) == 0 and simplify(L(b2)) == 0)
print("aux m^2+(a-1)m+b with a=-1,b=2 roots:", solve(m**2 - 2*m + 2, m))
print("W =", simplify(b1*diff(b2,x) - diff(b1,x)*b2))
