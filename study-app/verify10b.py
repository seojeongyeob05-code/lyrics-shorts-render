# 10강 2회차: 해설 237번(y1=1), 241번(Level 2) 검산 - 방법1 직접 대입, 방법2 공식 y2 = y1∫e^{-∫p}/y1^2
from sympy import symbols, exp, log, diff, simplify, integrate, Abs
x = symbols('x', positive=True)
def red(P, y1):
    U = simplify(exp(-integrate(P, x)) / y1**2); return simplify(y1 * integrate(U, x)), U
L237 = lambda y: simplify((1 - x**2)*diff(y, x, 2) + 2*x*diff(y, x))
L241 = lambda y: simplify((x - 1)*diff(y, x, 2) - x*diff(y, x) + y)
print("237 formula:", red(2*x/(1 - x**2), 1))
for nm, y in [("ans x^3-3x", x**3 - 3*x), ("x^3+3x", x**3 + 3*x), ("x^2-1", x**2 - 1), ("ln((x-1)/(x+1))", log((x - 1)/(x + 1)))]:
    print("  237", nm, "->", L237(y))
print("241 formula:", red(-x/(x - 1), x))
for nm, y in [("ans e^x", exp(x)), ("x e^x", x*exp(x)), ("(x-1)e^x", (x - 1)*exp(x)), ("e^-x", exp(-x))]:
    print("  241", nm, "->", L241(y))
print("d/dx(e^x/x) =", simplify(diff(exp(x)/x, x)))
