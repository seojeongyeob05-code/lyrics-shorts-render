# 14강 2회차: 해설 334번(cos^2 x 반각), 340번(곱+변형규칙) 검산
from sympy import symbols, cos, sin, diff, simplify, solve, expand, trigsimp, Function, dsolve, Eq, collect
x, A, B, C, D, E_, F = symbols('x A B C D E F')
L = lambda y: diff(y, x, 2) + y
import numpy as np
from sympy import lambdify
def fit(form, r, unk):
    # L(form) 은 미정계수에 대해 선형 → 여러 점에서 최소제곱, 잔차가 0 이면 그 틀로 풀림
    res = L(form) - r
    pts = np.linspace(0.3, 6.0, 25)
    cols = [lambdify(x, diff(res, u))(pts) * np.ones_like(pts) for u in unk]
    rhs = -lambdify(x, res.subs({u: 0 for u in unk}))(pts) * np.ones_like(pts)
    M = np.array(cols).T
    c, *_ = np.linalg.lstsq(M, rhs, rcond=None)
    err = np.abs(M @ c - rhs).max()
    return {str(u): round(float(v), 6) for u, v in zip(unk, c)}, "solvable" if err < 1e-9 else f"NOT solvable (resid {err:.2g})"
# 334: 방법1 틀 C + A cos2x + B sin2x 로 계수, 방법2 dsolve 와 비교
print("334 fit:", fit(C + A*cos(2*x) + B*sin(2*x), cos(x)**2, [A, B, C]))
yp = Eq(Function('y')(x).diff(x, 2) + Function('y')(x), cos(x)**2)
print("334 dsolve:", simplify(dsolve(yp).rhs))
print("334 no-rewrite form A cos^2x fails:", fit(A*cos(x)**2, cos(x)**2, [A]))
# 340
print("340 fit (x[(Ax+B)cos+(Cx+D)sin]):", fit(x*((A*x + B)*cos(x) + (C*x + D)*sin(x)), 2*x*sin(x), [A, B, C, D]))
print("340 no-modification form fails:", fit((A*x + B)*cos(x) + (C*x + D)*sin(x), 2*x*sin(x), [A, B, C, D]))
print("340 x(Acos+Bsin) fails:", fit(x*(A*cos(x) + B*sin(x)), 2*x*sin(x), [A, B]))
print("340 check:", simplify(L(-x**2*cos(x)/2 + x*sin(x)/2) - 2*x*sin(x)))
