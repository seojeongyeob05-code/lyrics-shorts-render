# 00강 검산: 기본 용어 문제들 (sympy ode_order, 대입 확인, dsolve)
from sympy import symbols, Function, Eq, exp, sin, cos, pi, diff, simplify, dsolve, solve, ode_order, Derivative
from sympy.solvers.ode import classify_ode

x, C, C1, C2, k = symbols('x C C1 C2 k')
y = Function('y')
print("order y''+3y'=sin x:", ode_order(y(x).diff(x, 2) + 3 * y(x).diff(x) - sin(x), y(x)))
print("order (y')^3 + y = 0:", ode_order(y(x).diff(x)**3 + y(x), y(x)))
# 선형 여부: sympy 분류에 1st/nth linear 가 있는지
for nm, e in [("y''+x^2y=e^x", y(x).diff(x, 2) + x**2 * y(x) - exp(x)), ("y'=y^2", y(x).diff(x) - y(x)**2),
              ("y'+sin y", y(x).diff(x) + sin(y(x))), ("y'+xy=x^2 y", y(x).diff(x) + x * y(x) - x**2 * y(x))]:
    hints = classify_ode(Eq(e, 0), y(x))
    print(f"  {nm:14} linear hint: {any('linear' in h and 'nonlinear' not in h for h in hints)}")
print("particular y=Ce^{2x}, y(0)=3:", solve(Eq(C * exp(0), 3), C))
print("y=Ce^{3x} in y'=ky -> k:", solve(Eq(diff(C * exp(3 * x), x), k * C * exp(3 * x)), k))
yy = C1 * cos(x) + C2 * sin(x)
sol = solve([Eq(yy.subs(x, 0), 2), Eq(diff(yy, x).subs(x, 0), 3)], [C1, C2])
print("C1,C2:", sol, "| y(pi/2):", yy.subs(sol).subs(x, pi / 2), "| dsolve:", dsolve(Eq(y(x).diff(x, 2) + y(x), 0), ics={y(0): 2, y(x).diff(x).subs(x, 0): 3}).rhs)
s_ = sin(x)
for nm, e in [("y''+y", diff(s_,x,2)+s_), ("y''-y", diff(s_,x,2)-s_), ("y'+y", diff(s_,x)+s_), ("y'-y", diff(s_,x)-s_)]:
    print("sin x in", nm, "->", simplify(e))
print("y=2 in y'=2y residual:", diff(2,x) - 2*2)
for nm, e in [("y''-(y')^3? order",0)]: pass
