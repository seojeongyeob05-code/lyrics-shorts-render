# 12강 2회차: 해설 273번 (2x+3)^2 y'' - 2(2x+3) y' + 4y = 0 검산 (방법1 대입, 방법2 t=2x+3 치환 후 dsolve)
from sympy import symbols, log, diff, simplify, Function, dsolve, Eq, sqrt, roots
x, t, c1, c2 = symbols('x t c1 c2', positive=True)
L = lambda y: simplify((2*x + 3)**2*diff(y, x, 2) - 2*(2*x + 3)*diff(y, x) + 4*y)
T = 2*x + 3
print("answer:", L(T*(c1 + c2*log(T))))
for nm, y in [("c1T+c2T^2", c1*T + c2*T**2), ("x(c1+c2 ln x)", x*(c1 + c2*log(x))), ("T^2(c1+c2 lnT)", T**2*(c1 + c2*log(T)))]:
    print("  wrong", nm, ":", L(y) != 0)
Y = Function('Y')
print("method2 t-eq:", dsolve(Eq(t**2*Y(t).diff(t, 2) - t*Y(t).diff(t) + Y(t), 0)).rhs)
m = symbols('m'); print("chain factor forgotten -> m^2-3m+4 roots:", roots(m**2 - 3*m + 4))
